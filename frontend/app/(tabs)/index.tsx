import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, ScrollView, Modal,
  TextInput, KeyboardAvoidingView, Platform, ActivityIndicator,
  Alert, StyleSheet, Animated, StatusBar, Keyboard, AppState
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, usePathname, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../store/AppContext';
import GradientCard from '../../components/ui/GradientCard';
import HomeHeader from '../../components/ui/HomeHeader';
import EmptyHouseIcon from '../../components/ui/EmptyHouseIcon';
import { THEMES } from '../../constants/Themes';
import { useThemeColors } from '../../hooks/useThemeColors';
import { Gem, House, getGems, upsertGemLog, upsertCreditLog, getPeriodLogStatus, deleteGemLogForDate, deleteStatusLogForDate, getLastLogDates, updateGemPin, updateGemSortOrders, getAllGemsWithHouse, GemWithHouse } from '../../services/database';
import { getTodaySteps, requestStepPermission, registerBackgroundTask } from '../../services/stepTrackerService';
import { useGlobalSteps } from '../../contexts/GlobalStepProvider';
import { exportAllHousesPDF } from '../../services/pdfExport';
import { getPeriodBounds, getNextPeriodStart, formatDateWith12h, getEffectiveEventMs, getEventDateInPeriod, getNextEventDate, getSkipAwareDisplayDate } from '../../utils/periodUtils';
import { cancelGemNotification } from '../../services/alarmService';
import { roundCurrency, CALC_LIMIT_MSG, isOverLimit, getCurrencySymbol, multiplyAndRound, maskAmountInput } from '../../utils/currency';
import ConfirmModal from '../../components/ui/ConfirmModal';
// overdueNotification import removed — overdue counter feature deprecated

type SortField = 'name' | 'index' | 'amount' | 'newest' | 'frequency' | 'status' | 'due' | 'custom' | 'house';

// SORT_OPTIONS labels are rendered via t() in the component render
const SORT_KEYS: SortField[] = ['newest', 'name', 'index', 'amount', 'frequency', 'status', 'due', 'custom'];
// In universal search mode, show cross-house-relevant sort options only
const SORT_KEYS_SEARCH: SortField[] = ['newest', 'name', 'house', 'amount', 'frequency', 'status', 'due'];

function GemCard({
  gem, themeIndex, onPress, periodStatus, colors, inEditMode, onPin, onMoveUp, onMoveDown, onPenPress, timeNow, lastLogDate, todaySteps, todayTimeMin,
}: {
  gem: Gem; themeIndex: number; onPress: () => void;
  periodStatus: 'completed' | 'missed' | null;
  colors: ReturnType<typeof useThemeColors>;
  inEditMode: boolean;
  onPin: (gem: Gem) => void;
  onMoveUp: (gem: Gem) => void;
  onMoveDown: (gem: Gem) => void;
  onPenPress: (gemId: number) => void;
  timeNow?: number;
  lastLogDate?: string | null;
  todaySteps?: number;
  todayTimeMin?: number;
}) {
  const theme = THEMES[themeIndex] ?? THEMES[0];
  const { t } = useTranslation();
  const scale = useRef(new Animated.Value(1)).current;
  const checkProgressInterval = useRef<ReturnType<typeof setInterval>>(undefined);
  const [checkProgress, setCheckProgress] = useState(0);
  const longPressJustFired = useRef(false);

  // Checkbox: 1s hold → opens Log Entry modal (full log with notes, amounts)
  const handleCheckPressIn = (e: any) => {
    e.stopPropagation?.();
    const start = Date.now();
    checkProgressInterval.current = setInterval(() => {
      const p = Math.min((Date.now() - start) / 1000, 1);
      setCheckProgress(p);
      if (p >= 1) {
        clearInterval(checkProgressInterval.current!);
        setCheckProgress(0);
        longPressJustFired.current = true;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        Animated.sequence([
          Animated.spring(scale, { toValue: 1.05, useNativeDriver: true, speed: 60 }),
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 40 }),
        ]).start();
        onPenPress(gem.id);
      }
    }, 32);
  };
  const handleCheckPressOut = (e: any) => {
    e.stopPropagation?.();
    if (checkProgressInterval.current) clearInterval(checkProgressInterval.current);
    setCheckProgress(0);
    setTimeout(() => { longPressJustFired.current = false; }, 100);
  };

  // Due indicator text — with countdown if due today
  const period = getPeriodBounds(gem);
  const dueLabel = (() => {
    if (gem.status !== 'active') return gem.status.toUpperCase();

    // Step trackers with a started timestamp: show "Counting since <time>"
    // Step trackers whose start is in the future: show "Starts: <time>"
    if (gem.is_step_tracker === 1) {
      const startTs = gem.step_start_timestamp;
      if (startTs) {
        const startDt = new Date(startTs);
        const hasStarted = startDt.getTime() <= (timeNow ?? Date.now());
        const startDate = startTs.slice(0, 10);
        const startTime = startTs.slice(11, 16);
        const label = formatDateWith12h(startDate, startTime);
        return hasStarted
          ? t('dp.counting_since', { date: label, defaultValue: `Counting since ${label}` })
          : t('dp.starts_on', { date: label, defaultValue: `Starts: ${label}` });
      }
    }

    // All gem types: if start_date is in the future, show "Starts: ..." — NOT "Due Today".
    const nowMs = timeNow ?? Date.now();
    const [sh, sm] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);
    const startD = new Date(gem.start_date + 'T00:00:00');
    startD.setHours(sh, sm, 0, 0);
    if (startD.getTime() > nowMs) {
      return t('dp.starts_on', {
        date: formatDateWith12h(gem.start_date, gem.start_time),
        defaultValue: `Starts: ${formatDateWith12h(gem.start_date, gem.start_time)}`,
      });
    }

    if (!gem.is_frequency_on) {
      if (periodStatus === 'completed' || periodStatus === 'missed') {
        if (lastLogDate) {
          return periodStatus === 'completed'
            ? t('dp.done_date', { date: formatDateWith12h(lastLogDate, gem.start_time) })
            : t('dp.missed_date', { date: formatDateWith12h(lastLogDate, gem.start_time) });
        }
        return (periodStatus === 'completed' ? t('dp.done') : t('dp.missed')) + ':';
      }
      const dueDate = gem.start_date;
      const today = format(new Date(), 'yyyy-MM-dd');
      if (dueDate === today) {
        const [hStr, mStr] = (gem.start_time || '00:00').split(':');
        const dueMs = new Date().setHours(parseInt(hStr) || 0, parseInt(mStr) || 0, 0, 0);
        const now = timeNow ?? Date.now();
        const diff = dueMs - now;
        if (diff > 0) {
          const hrs = Math.floor(diff / 3600000);
          const mins = Math.floor((diff % 3600000) / 60000);
          return hrs > 0 ? t('dp.due_in_hm', { hrs, mins }) : t('dp.due_in_m', { mins });
        }
      }
      return t('dp.due_label', { date: formatDateWith12h(gem.start_date, gem.start_time) });
    }
    if (periodStatus === 'completed' || periodStatus === 'missed') {
      return t('dp.next_label', { date: formatDateWith12h(getNextEventDate(gem), gem.start_time) });
    }
    // Unified window: show current event label until windowEnd, then flip to "Next"
    const [hStr, mStr] = (gem.start_time || '00:00').split(':');
    const hh = parseInt(hStr) || 0;
    const mm = parseInt(mStr) || 0;
    const displayDate = getSkipAwareDisplayDate(gem, period.start, period.end);
    const eventDate = new Date(displayDate + 'T00:00:00');
    eventDate.setHours(hh, mm, 0, 0);
    const eventMs = eventDate.getTime();
    const now = timeNow ?? Date.now();
    if (now >= getEventWindowEnd(eventMs)) {
      // Window has closed → show next period label
      return t('dp.next_label', { date: formatDateWith12h(getNextEventDate(gem), gem.start_time) });
    }
    // Within active window: live countdown if event is today, else show event timestamp
    if (displayDate === format(new Date(), 'yyyy-MM-dd')) {
      const diff = eventMs - now;
      if (diff > 0) {
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        return hrs > 0 ? t('dp.due_in_hm', { hrs, mins }) : t('dp.due_in_m', { mins });
      }
    }
    return t('dp.due_label', { date: formatDateWith12h(displayDate, gem.start_time) });
  })();

  // Amber dot: visible only once now >= the actual event time (not from window open).
  const isInGrace = (() => {
    if (gem.status !== 'active') return false; // stopped gems show no background activity
    if (!gem.is_frequency_on || periodStatus === 'completed' || periodStatus === 'missed') return false;
    const [hStr, mStr] = (gem.start_time || '00:00').split(':');
    const d = new Date(getSkipAwareDisplayDate(gem, period.start, period.end) + 'T00:00:00');
    d.setHours(parseInt(hStr) || 0, parseInt(mStr) || 0, 0, 0);
    const now = timeNow ?? Date.now();
    const windowEnd = getEventWindowEnd(d.getTime());
    return now >= d.getTime() && now < windowEnd;
  })();

  const dueColor = (() => {
    if (gem.status !== 'active') return colors.status.stopped;
    return colors.text.tertiary; // Always neutral — completed/missed state shown via checkbox, not timestamp color
  })();

  // Checkbox visual
  const checkBg = periodStatus === 'completed' ? '#10B981' : periodStatus === 'missed' ? '#EF4444' : 'transparent';
  const checkBorder = periodStatus === 'completed' ? '#10B981' : periodStatus === 'missed' ? '#EF4444' : 'rgba(255,255,255,0.35)';
  const checkSymbol = periodStatus === 'completed' ? '✓' : periodStatus === 'missed' ? '✕' : '';
  const checkLabel = periodStatus === 'completed' ? t('dp.done') : periodStatus === 'missed' ? t('dp.missed') : t('dp.hold_to_log');
  const checkLabelColor = periodStatus === 'completed' ? '#10B981' : periodStatus === 'missed' ? '#EF4444' : 'rgba(255,255,255,0.4)';

  // Frequency display
  const freqLabel = (() => {
    if (!gem.is_frequency_on) return t('dp.one_time');
    if (gem.frequency_type) {
      const ftMap: Record<string, string> = {
        day: t('dp.freq_daily'), week: t('dp.freq_weekly'), fortnight: t('dp.freq_fortnightly'),
        month: t('dp.freq_monthly'), quarter: t('dp.freq_quarterly'),
        'half-year': t('dp.freq_biannual'), year: t('dp.freq_yearly'),
        'two-years': t('dp.freq_2yearly'), custom: `${gem.custom_interval_days ?? 14}d`,
      };
      return ftMap[gem.frequency_type] ?? gem.frequency_type;
    }
    return gem.frequency === 'select_days' && gem.frequency_details
      ? gem.frequency_details.split(',').map((d: string) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(d)]).filter(Boolean).join(', ')
      : gem.frequency;
  })();

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity testID={`gem-card-${gem.id}`} onPress={() => { if (!longPressJustFired.current) onPress(); }} activeOpacity={0.85}>
        <GradientCard themeIndex={themeIndex} style={styles.gemCard}>
          <View style={styles.gemCardInner}>
            {/* Top row: index + due indicator */}
            <View style={styles.gemCardTop}>
              <View style={styles.gemIndexContainer}>
                <Text style={[styles.gemIndex, { color: theme.accent }]}>
                  #{String(gem.gem_index).padStart(2, '0')}
                </Text>
                {gem.is_step_tracker === 1 && (
                  <MaterialCommunityIcons name="shoe-print" size={13} color="rgba(255,255,255,0.55)" style={{ marginLeft: 6 }} />
                )}
              </View>
              {inEditMode ? (
                /* Edit mode: show pin + reorder buttons */
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TouchableOpacity testID={`pin-btn-${gem.id}`} onPress={() => onPin(gem)} style={styles.pinBtn}>
                    <Feather name="bookmark" size={14} color={gem.is_pinned ? theme.accent : 'rgba(255,255,255,0.35)'} />
                  </TouchableOpacity>
                  <TouchableOpacity testID={`move-up-${gem.id}`} onPress={() => onMoveUp(gem)} style={styles.reorderBtn}>
                    <Feather name="chevron-up" size={14} color="rgba(255,255,255,0.6)" />
                  </TouchableOpacity>
                  <TouchableOpacity testID={`move-down-${gem.id}`} onPress={() => onMoveDown(gem)} style={styles.reorderBtn}>
                    <Feather name="chevron-down" size={14} color="rgba(255,255,255,0.6)" />
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  {/* Orange dot: persistent for ACTIVE step gems (always counting),
                      or grace-window indicator for normal gems. */}
                  {(() => {
                    const stepActive = gem.is_step_tracker === 1
                      && gem.status === 'active'
                      && gem.step_start_timestamp
                      && new Date(gem.step_start_timestamp).getTime() <= (timeNow ?? Date.now());
                    if (stepActive || isInGrace) {
                      return <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#F59E0B' }} />;
                    }
                    return null;
                  })()}
                  {!!gem.is_alarm_on && gem.status === 'active' && (
                    <Feather name="bell" size={10} color={dueColor} style={{ opacity: 0.75 }} />
                  )}
                  <Text style={[styles.dueLabel, { color: dueColor }]}>{dueLabel}</Text>
                </View>
              )}
            </View>

            {/* Gem name */}
            <Text style={[styles.gemName, { color: theme.textLight }]} numberOfLines={1} ellipsizeMode="tail">{gem.name}</Text>

            {/* Step Tracker: progress bar + live counter (status moved to top-right dueLabel) */}
            {gem.is_step_tracker === 1 && (() => {
              const hasStarted = gem.step_start_timestamp && new Date(gem.step_start_timestamp) <= new Date();
              const targetSteps = gem.ch1_target ?? 0;
              const currentSteps = todaySteps ?? 0;
              const walkMin = todayTimeMin ?? 0;
              const pct = targetSteps > 0 ? Math.min(100, (currentSteps / targetSteps) * 100) : 0;
              const hrs = Math.floor(walkMin / 60);
              const mins = walkMin % 60;
              const timeLabel = hrs > 0 ? `${hrs}h ${String(mins).padStart(2, '0')}m` : `${mins}m`;
              if (!hasStarted) return null;
              return (
                <View style={{ marginTop: 4, marginBottom: 2 }}>
                  {/* Progress bar */}
                  {targetSteps > 0 && (
                    <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden', marginBottom: 4 }}>
                      <View style={{ height: '100%', width: `${pct}%`, backgroundColor: theme.accent, borderRadius: 2 }} />
                    </View>
                  )}
                  {/* Live steps + walk time */}
                  <Text style={{ fontSize: 11, color: theme.accent, fontWeight: '600' }}>
                    {currentSteps.toLocaleString()}{targetSteps > 0 ? ` / ${targetSteps.toLocaleString()}` : ''} {t('dp.steps_label', { defaultValue: 'steps' })}
                    <Text style={{ color: 'rgba(255,255,255,0.5)', fontWeight: '400' }}>  ·  {timeLabel}</Text>
                  </Text>
                </View>
              );
            })()}

            {/* Bottom row: amount + checkbox */}
            <View style={styles.gemBottom}>
              <View style={styles.priceRow}>
                <Text style={[styles.gemAmount, { color: theme.accent }]}>
                  {(gem.is_financial ?? 1) !== 0 ? (
                    <>
                      {getCurrencySymbol()}{roundCurrency(gem.amount * (gem.quantity ?? 1)).toFixed(2)}
                      <Text style={styles.gemFreq}>{gem.is_frequency_on ? ` / ${freqLabel}` : ` · ${freqLabel}`}</Text>
                    </>
                  ) : (
                    <>
                      {[gem.ch1_label, gem.ch2_enabled ? gem.ch2_label : null].filter(Boolean).join(' · ') || t('dp.measure_label')}
                      <Text style={styles.gemFreq}>{gem.is_frequency_on ? ` / ${freqLabel}` : ` · ${freqLabel}`}</Text>
                    </>
                  )}
                </Text>
              </View>

              {/* Tri-state checkbox — ALL active gems, disabled for Step Trackers */}
              {gem.status === 'active' && (
                gem.is_step_tracker === 1 ? (
                  <View style={styles.checkboxRow}>
                    <Text style={[styles.checkLabel, { color: 'rgba(255,255,255,0.35)' }]}>{t('dp.step_auto')}</Text>
                    <View style={[styles.triCheckbox, { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.25)', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }]}>
                      <MaterialCommunityIcons name="shoe-print" size={15} color="rgba(255,255,255,0.55)" />
                    </View>
                  </View>
                ) : (
                <View style={styles.checkboxRow}>
                  <Text style={[styles.checkLabel, { color: checkLabelColor }]}>{checkLabel}</Text>
                  <TouchableOpacity
                    testID={`checkbox-${gem.id}`}
                    onPressIn={handleCheckPressIn}
                    onPressOut={handleCheckPressOut}
                    style={[styles.triCheckbox, { backgroundColor: checkBg, borderColor: checkBorder, overflow: 'hidden' }]}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    {checkProgress > 0 && checkSymbol === '' && (
                      <View style={{
                        position: 'absolute', top: 0, left: 0, bottom: 0,
                        width: `${checkProgress * 100}%`,
                        backgroundColor: '#10B981',
                        opacity: 0.55,
                        borderRadius: 6,
                      }} />
                    )}
                    <Text style={styles.triCheckSymbol}>{checkSymbol}</Text>
                  </TouchableOpacity>
                </View>
                )
              )}
            </View>

            {/* Sparkline row removed — trend visualization moved to Analytics tab only */}

            {gem.legacy_balance > 0 && (
              <Text style={[styles.legacyBadge, { color: colors.text.tertiary }]}>
                Legacy {getCurrencySymbol()}{gem.legacy_balance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </Text>
            )}
          </View>
        </GradientCard>
      </TouchableOpacity>
    </Animated.View>
  );
}

// ── Event-based Active Window helpers ────────────────────────────────────────
// Events with start_time 00:00–05:00 are "early-bird"; all others are "standard".
// Early-Bird window: 23:00 (Day N-1) → 23:00 (Day N)
// Standard window:   02:00 (Day N)   → 02:00 (Day N+1)
function getEventWindowEnd(eventMs: number): number {
  const d = new Date(eventMs);
  const isEarlyBird = d.getHours() < 5 || (d.getHours() === 5 && d.getMinutes() === 0);
  if (isEarlyBird) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 0, 0, 0).getTime();
  }
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 2, 0, 0, 0).getTime();
}

function getEventWindowStart(eventMs: number): number {
  const d = new Date(eventMs);
  const isEarlyBird = d.getHours() < 5 || (d.getHours() === 5 && d.getMinutes() === 0);
  if (isEarlyBird) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 23, 0, 0, 0).getTime();
  }
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 2, 0, 0, 0).getTime();
}

export default function HouseDashboard() {
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();  // registers this component with i18n — auto-re-renders on language change
  const { wallet, houses, gems, selectedHouseId, dbIntegrity, loading,
    setSelectedHouse, createHouseAction, updateHouseAction, deleteHouseAction, refreshGems, refreshHouses } = useApp();
  const [localGems, setLocalGems] = useState<Gem[]>([]);
  const [periodStatuses, setPeriodStatuses] = useState<Record<number, 'completed' | 'missed' | null>>({});
  const [lastLogDates, setLastLogDates] = useState<Record<number, string | null>>({});
  const [searchQuery, setSearchQuery] = useState('');
  // Universal Search state
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [globalGems, setGlobalGems] = useState<GemWithHouse[]>([]);
  // Per-house gem counts for "X / 50" display on House tabs and Info modal
  const [houseGemCounts, setHouseGemCounts] = useState<Record<number, number>>({});

  // Refresh per-house counts whenever the house list, the selected house's
  // gems, or the global gem list changes (gems can be added in any house
  // via the Universal Search → gem detail flow).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { getGemCountsByHouse } = await import('../../services/database');
        const counts = await getGemCountsByHouse();
        if (!cancelled) setHouseGemCounts(counts);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [houses, localGems, globalGems]);

  const handleSearchFocus = useCallback(async () => {
    setIsSearchFocused(true);
    const all = await getAllGemsWithHouse();
    setGlobalGems(all);
  }, []);

  // When the home screen regains focus (e.g., the user returned from a gem
  // detail screen and deleted the gem there), re-pull the universal search
  // results so deleted gems disappear immediately — no more "ghost" rows.
  useFocusEffect(
    useCallback(() => {
      if (isSearchFocused) {
        getAllGemsWithHouse().then(setGlobalGems).catch(() => {});
      }
    }, [isSearchFocused])
  );

  const handleSearchClear = useCallback(() => {
    setSearchQuery('');
    setIsSearchFocused(false);
    setGlobalGems([]);
    Keyboard.dismiss();
  }, []);

  const filteredGlobalGems = useMemo(() => {
    if (!isSearchFocused) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return globalGems;
    return globalGems.filter(g =>
      g.name.toLowerCase().includes(q) ||
      g.house_name.toLowerCase().includes(q)
    );
  }, [isSearchFocused, globalGems, searchQuery]);

  const [timeNow, setTimeNow] = useState(Date.now());

  // Keyboard-aware lift — when keyboard is hidden on Android, force-add 64dp
  // bottom padding so Save/Cancel buttons clear the gesture-nav bar (the
  // "Keypad Clue" workaround — useSafeAreaInsets returns 0 inside Modals).
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);
  const modalBottomLift = keyboardVisible
    ? Math.max(insets.bottom, 16)
    : Math.max(insets.bottom + 16, 64);

  // Phase 28 — Step Tracker live data (now driven by GlobalStepProvider so
  // counts keep accumulating regardless of which House is open or whether
  // this screen is mounted).
  const { stepsByGemId } = useGlobalSteps();
  const stepCounts = stepsByGemId;

  // ── Event-window display filter ──────────────────────────────────────────
  // Tick/Cross shows only while now < getEventWindowEnd(logEventMs).
  // One-time gems (is_frequency_on=0) are exempt — their status is permanent.
  // ── Rolling-Wipe Logic (per UX spec) ─────────────────────────────────────
  // Status badge stays visible only inside the gem's "active event window":
  //   • Early Gem  (start_time 00:00 – 04:59): wipe at 23:00 ON the event day
  //   • Normal Gem (start_time 05:00 – 23:59): wipe at 02:00 the DAY AFTER the event
  //   • Step Gem:  exempt — persistent for as long as the gem is active
  //
  // We compute `eventMs` for the LAST log's date (or the gem's own start_date
  // for one-time gems), then call `getEventWindowEnd(eventMs)` to get the
  // wipe instant. While `now < windowEnd` we show the dbStatus; afterwards
  // we return `null` (Hold-to-Log) regardless of the period's overall status.
  const displayStatuses = useMemo<Record<number, 'completed' | 'missed' | null>>(() => {
    const now = timeNow;
    const result: Record<number, 'completed' | 'missed' | null> = {};
    for (const gem of localGems) {
      if (gem.status !== 'active') continue;
      const dbStatus = periodStatuses[gem.id] ?? null;
      if (!dbStatus) { result[gem.id] = null; continue; }
      // Step gems: exempt from wipe — persistent status while active
      if (gem.is_step_tracker === 1) { result[gem.id] = dbStatus; continue; }

      // Determine the "event date" used to compute the wipe window:
      //   - Recurring gems: the date of the most-recent log in the current period
      //   - One-time gems:  the gem's own start_date
      const logDate = gem.is_frequency_on
        ? lastLogDates[gem.id]
        : gem.start_date;
      if (!logDate) { result[gem.id] = null; continue; }

      const [h, m] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);
      const eventDt = new Date(logDate + 'T00:00:00');
      eventDt.setHours(h, m, 0, 0);
      // While now < windowEnd → show status; after that → wipe to null.
      result[gem.id] = now < getEventWindowEnd(eventDt.getTime()) ? dbStatus : null;
    }
    return result;
  }, [localGems, periodStatuses, lastLogDates, timeNow]);

  
  // New House Modal
  const [showAddHouse, setShowAddHouse] = useState(false);
  const [houseName, setHouseName] = useState('');
  const [houseDescription, setHouseDescription] = useState('');
  const [houseTheme, setHouseTheme] = useState(0);
  const [creating, setCreating] = useState(false);
  
  // House Info Modal
  const [showHouseInfo, setShowHouseInfo] = useState(false);
  const [infoHouse, setInfoHouse] = useState<House | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTheme, setEditTheme] = useState(0);
  const [saving, setSaving] = useState(false);
  
  const [exportingAll, setExportingAll] = useState(false);

  // Delete House Confirm Modal
  const [showDeleteHouseModal, setShowDeleteHouseModal] = useState(false);
  const [alertMsg, setAlertMsg] = useState<{ title: string; message: string } | null>(null);

  // Sort & Edit Mode
  const [gemEditMode, setGemEditMode] = useState(false);
  const [sortField, setSortField] = useState<SortField>('newest');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showSortModal, setShowSortModal] = useState(false);

  // Sorted version of global search results — applies the shared sortField/sortDir state
  // Declared AFTER sortField/sortDir to avoid temporal dead zone
  const sortedGlobalGems = useMemo(() => {
    if (!isSearchFocused) return [];
    const nowMs = Date.now();
    const sorted = [...filteredGlobalGems];
    sorted.sort((a, b) => {
      let diff = 0;
      switch (sortField) {
        case 'house': diff = a.house_name.localeCompare(b.house_name); break;
        case 'name': diff = a.name.localeCompare(b.name); break;
        case 'amount': diff = a.amount - b.amount; break;
        case 'newest': diff = (a.committed_at ?? a.created_at) - (b.committed_at ?? b.created_at); break;
        case 'frequency': {
          const fa = a.frequency_type || a.frequency;
          const fb = b.frequency_type || b.frequency;
          diff = fa.localeCompare(fb); break;
        }
        case 'status': {
          // Cross-house: sort by gem lifecycle status (active first, stopped next, draft last)
          const GS: Record<string, number> = { active: 0, stopped: 1, draft: 2 };
          diff = (GS[a.status] ?? 3) - (GS[b.status] ?? 3); break;
        }
        case 'due': {
          // Stopped/draft gems have no meaningful due date — push to end
          const aActive = a.status === 'active';
          const bActive = b.status === 'active';
          if (!aActive && !bActive) { diff = 0; break; }
          if (!aActive) { diff = 1; break; }
          if (!bActive) { diff = -1; break; }
          const ta = getEffectiveEventMs(a, null, nowMs);
          const tb = getEffectiveEventMs(b, null, nowMs);
          diff = ta !== tb ? ta - tb : (b.committed_at ?? b.created_at ?? 0) - (a.committed_at ?? a.created_at ?? 0);
          break;
        }
        default: diff = (a.committed_at ?? a.created_at) - (b.committed_at ?? b.created_at);
      }
      return sortDir === 'asc' ? diff : -diff;
    });
    return sorted;
  }, [filteredGlobalGems, isSearchFocused, sortField, sortDir]);

  // Quick-Log (gem-card pencil — 1s hold)
  const [showQuickLog, setShowQuickLog] = useState(false);
  const [qlGemId, setQlGemId] = useState<number | null>(null);
  const [qlGem, setQlGem] = useState<Gem | null>(null);
  const [qlDate, setQlDate] = useState<string>('');
  const [qlAmount, setQlAmount] = useState('');
  const [qlQuantity, setQlQuantity] = useState('1');
  const [qlPenaltyAmount, setQlPenaltyAmount] = useState('0');
  const [qlPenaltyQuantity, setQlPenaltyQuantity] = useState('0');
  const [qlAdjustment, setQlAdjustment] = useState('0');
  const [qlNoLogQty, setQlNoLogQty] = useState('1'); // ±Quantity for No Log mode
  const [qlNotes, setQlNotes] = useState('');
  const [qlStatus, setQlStatus] = useState<'completed' | 'missed' | null>(null);
  // Phase 13 — dual-channel quick-log
  const [qlCredit, setQlCredit] = useState('');
  const [qlVal1, setQlVal1] = useState('');
  const [qlVal2, setQlVal2] = useState('');

  const loadHouseData = useCallback(async (houseId: number) => {
    const g = await getGems(houseId);
    setLocalGems(g);
    const activeGems = g.filter(gem => gem.status === 'active');
    // Load period statuses for ALL gems (including one-time)
    const statusEntries = await Promise.all(
      activeGems.map(async (gem) => {
        const period = getPeriodBounds(gem);
        if (!period.start) return [gem.id, null] as const;
        const status = await getPeriodLogStatus(gem.id, period.start, period.end);
        return [gem.id, status] as const;
      })
    );
    const statuses: Record<number, 'completed' | 'missed' | null> = {};
    for (const [id, s] of statusEntries) statuses[id] = s;
    setPeriodStatuses(statuses);
    const activeIds = activeGems.map(gem => gem.id);
    const dates = await getLastLogDates(activeIds);
    setLastLogDates(dates);
    // Update app badge/notification (no-op — overdue counter removed)
    // updateOverdueBadge(activeGems, statuses);
  }, []);

  // ── Rolling-Wipe SCHEDULER (per UX spec) ─────────────────────────────────
  // Beyond the render-time gate (the displayStatuses memo below), we also
  // schedule a one-shot timer that fires AT the exact wipe moment so the UI
  // refreshes instantly without waiting for the next 60-s tick.
  //
  // For every visible non-step gem with a logged status:
  //   • Early Gem  (start_time 00:00–04:59): wipe at 23:00 ON the event day
  //   • Normal Gem (start_time 05:00–23:59): wipe at 02:00 the day AFTER event
  //
  // We compute the EARLIEST upcoming wipe across all gems, then setTimeout()
  // to that instant. When it fires, `setTimeNow(Date.now())` is called → the
  // memo recomputes → any gem whose window has just ended drops back to
  // "Hold to Log" instantly (no 60-s lag, no leftover badge until the next
  // app focus).
  useEffect(() => {
    if (localGems.length === 0) return;
    const now = Date.now();
    let nextWipe = Infinity;
    for (const gem of localGems) {
      if (gem.status !== 'active' || gem.is_step_tracker === 1) continue;
      // Only schedule for gems whose status is currently visible (i.e. inside
      // their window). Otherwise there's nothing to wipe.
      const dbStatus = periodStatuses[gem.id] ?? null;
      if (!dbStatus) continue;
      const logDate = gem.is_frequency_on ? lastLogDates[gem.id] : gem.start_date;
      if (!logDate) continue;
      const [h, m] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);
      const eventDt = new Date(logDate + 'T00:00:00');
      eventDt.setHours(h, m, 0, 0);
      const windowEnd = getEventWindowEnd(eventDt.getTime());
      // Add a 1-second cushion to ensure we tick AFTER the boundary, never before
      if (windowEnd > now && windowEnd + 1000 < nextWipe) nextWipe = windowEnd + 1000;
    }
    if (!isFinite(nextWipe)) return;
    const ms = nextWipe - now;
    // Cap to 24 h so a stuck very-far-future computation never blocks the GC
    const timer = setTimeout(() => setTimeNow(Date.now()), Math.min(ms, 24 * 60 * 60 * 1000));
    return () => clearTimeout(timer);
  }, [localGems, periodStatuses, lastLogDates, timeNow]);

  // Update timeNow every 60 seconds for live countdown display
  useEffect(() => {
    const interval = setInterval(() => setTimeNow(Date.now()), 60_000);
    // Also refresh immediately when the app returns to foreground — guarantees
    // the rolling-wipe boundary (23:00 / 02:00) is honoured even if the user
    // backgrounded the app a few hours earlier and the JS timer was throttled.
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        setTimeNow(Date.now());
        // Also re-pull period statuses + last-log dates so a wipe is reflected
        // both visually and in the underlying memo dependencies.
        if (selectedHouseId) loadHouseData(selectedHouseId);
      }
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [selectedHouseId, loadHouseData]);

  // Reload sparkline and statuses when pathname changes back to '/' (returning from gem detail)
  const pathname = usePathname();
  useEffect(() => {
    if (selectedHouseId) loadHouseData(selectedHouseId);
  }, [pathname, selectedHouseId, loadHouseData]);

  useEffect(() => {
    if (selectedHouseId) {
      loadHouseData(selectedHouseId);
    } else {
      setLocalGems([]);
      setPeriodStatuses({});
    }
  }, [selectedHouseId, gems]);

  const handleExportAll = async () => {
    setExportingAll(true);
    try {
      const result = await exportAllHousesPDF();
      Alert.alert(result.success ? t('gn.export_complete') : t('rp.export_failed'), result.message);
    } catch (e: any) {
      Alert.alert(t('rp.export_failed'), e.message || 'Could not generate PDF.');
    } finally {
      setExportingAll(false);
    }
  };

  // ── Sort logic ────────────────────────────────────────────────────────────

  const sortedGems = useMemo(() => {
    const base = searchQuery.trim()
      ? localGems.filter(g => g.name.toLowerCase().includes(searchQuery.toLowerCase()))
      : localGems;

    let sorted = [...base];
    sorted.sort((a, b) => {
      let diff = 0;
      switch (sortField) {
        case 'name': diff = a.name.localeCompare(b.name); break;
        case 'index': diff = a.gem_index - b.gem_index; break;
        case 'amount': diff = a.amount - b.amount; break;
        case 'newest': diff = (a.committed_at ?? a.created_at) - (b.committed_at ?? b.created_at); break;
        case 'frequency': {
          const fa = a.frequency_type || a.frequency;
          const fb = b.frequency_type || b.frequency;
          diff = fa.localeCompare(fb); break;
        }
        case 'status': {
          const SO: Record<string, number> = { completed: 0, missed: 1 };
          const sa = periodStatuses[a.id] ?? null;
          const sb = periodStatuses[b.id] ?? null;
          diff = (SO[sa as string] ?? 2) - (SO[sb as string] ?? 2); break;
        }
        case 'due': {
          const nowMs = Date.now();
          const sa = periodStatuses[a.id] ?? null;
          const sb = periodStatuses[b.id] ?? null;
          // Stopped/draft gems have no meaningful due date — push to end
          const aActive = a.status === 'active';
          const bActive = b.status === 'active';
          if (!aActive && !bActive) { diff = 0; break; }
          if (!aActive) { diff = 1; break; }
          if (!bActive) { diff = -1; break; }
          const ta = getEffectiveEventMs(a, sa, nowMs);
          const tb = getEffectiveEventMs(b, sb, nowMs);
          // Primary: effective event timestamp; secondary: most recently edited gem ranks first
          diff = ta !== tb
            ? ta - tb
            : (b.committed_at ?? b.created_at ?? 0) - (a.committed_at ?? a.created_at ?? 0);
          break;
        }
        case 'custom': diff = (a.sort_order ?? 0) - (b.sort_order ?? 0); break;
        default: diff = (a.committed_at ?? a.created_at) - (b.committed_at ?? b.created_at);
      }
      return sortDir === 'asc' ? diff : -diff;
    });
    // Pinned gems always first
    const pinned = sorted.filter(g => g.is_pinned);
    const unpinned = sorted.filter(g => !g.is_pinned);
    return [...pinned, ...unpinned];
  }, [localGems, searchQuery, sortField, sortDir, periodStatuses]);

  // ── Pin / Reorder callbacks ───────────────────────────────────────────────

  const handlePin = useCallback(async (gem: Gem) => {
    const newVal = gem.is_pinned ? 0 : 1;
    await updateGemPin(gem.id, newVal);
    setLocalGems(prev => prev.map(g => g.id === gem.id ? { ...g, is_pinned: newVal } : g));
  }, []);

  const handleMoveUp = useCallback(async (gem: Gem) => {
    setLocalGems(prev => {
      const idx = prev.findIndex(g => g.id === gem.id);
      if (idx <= 0) return prev;
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      const updates = next.map((g, i) => ({ id: g.id, sortOrder: i }));
      updateGemSortOrders(updates);
      return next.map((g, i) => ({ ...g, sort_order: i }));
    });
    if (sortField !== 'custom') { setSortField('custom'); setSortDir('asc'); }
  }, [sortField]);

  const handleMoveDown = useCallback(async (gem: Gem) => {
    setLocalGems(prev => {
      const idx = prev.findIndex(g => g.id === gem.id);
      if (idx < 0 || idx >= prev.length - 1) return prev;
      const next = [...prev];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      const updates = next.map((g, i) => ({ id: g.id, sortOrder: i }));
      updateGemSortOrders(updates);
      return next.map((g, i) => ({ ...g, sort_order: i }));
    });
    if (sortField !== 'custom') { setSortField('custom'); setSortDir('asc'); }
  }, [sortField]);

  // ── Quick-Log (house-bar pencil) ─────────────────────────────────────────

  // ── Quick-Log (gem-card pencil → opens for specific gem) ────────────────

  const handlePenPress = useCallback((gemId: number) => {
    // Look in local gems first; fall back to global search results for cross-house logging
    const gem = localGems.find(g => g.id === gemId) ?? (globalGems.find(g => g.id === gemId) as Gem | undefined);
    if (!gem) return;
    setQlGem(gem);
    // Compute the CURRENT PERIOD's event timestamp directly — same as isInGrace amber dot.
    // Do NOT use getEffectiveEventMs here: it has 12h-grace "flip to next period" logic
    // that incorrectly returns a future event for already-logged or late-night gems.
    const period = getPeriodBounds(gem);
    const [hh, mm] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);
    const eventDateStr = getSkipAwareDisplayDate(gem, period.start, period.end);
    const eventD = new Date(eventDateStr + 'T00:00:00');
    eventD.setHours(hh, mm, 0, 0);
    const currentEventMs = eventD.getTime();

    // Unified window-based guardrail: block logging outside the event's active window.
    const windowStart = getEventWindowStart(currentEventMs);
    const windowEnd = getEventWindowEnd(currentEventMs);
    const nowMs = Date.now();
    if (nowMs < windowStart || nowMs > windowEnd) {
      Alert.alert('', t('gn.future_log_restriction', { gemName: gem.name }));
      return;
    }

    setQlGemId(gemId);
    setQlDate(eventDateStr);
    setQlAmount(String(gem.amount));
    setQlQuantity(String(gem.quantity ?? 1));
    setQlPenaltyAmount(String(gem.penalty_amount ?? 0));
    setQlPenaltyQuantity(String(gem.penalty_quantity ?? 0));
    setQlAdjustment('0');
    setQlCredit('0');
    setQlNotes('');
    // Pre-fill channel inputs with gem's target value for non-financial gems (editable by user)
    setQlVal1(gem.is_financial === 0 && gem.ch1_enabled !== 0 ? String(gem.ch1_target ?? '') : '');
    setQlVal2(gem.is_financial === 0 && gem.ch2_enabled !== 0 ? String(gem.ch2_target ?? '') : '');
    // Default to 'completed' for unlogged/reset gems; preserve 'missed' if already logged missed
    setQlStatus(displayStatuses[gemId] === 'missed' ? 'missed' : 'completed');
    setShowQuickLog(true);
  }, [localGems, globalGems, displayStatuses, t]);

  const MAX_LOG_AMOUNT = 1_000_000_000;

  const handleQlAmountChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQlAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(qlQuantity) === 0 || qlQuantity === '')) {
      setQlQuantity('1');
    }
  };

  const handleQlQuantityChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQlQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(qlAmount) === 0 || qlAmount === '')) {
      setQlAmount('1');
    }
  };

  const handleQlPenaltyAmountChange = (text: string) => {
    // Bidirectional: +ve = penalty/fine (deducts from net), -ve = reversal (reduces deduction)
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQlPenaltyAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(qlPenaltyQuantity) === 0 || qlPenaltyQuantity === '')) {
      setQlPenaltyQuantity('1');
    }
  };

  const handleQlPenaltyQuantityChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQlPenaltyQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(qlPenaltyAmount) === 0 || qlPenaltyAmount === '')) {
      setQlPenaltyAmount('1');
    }
  };

  const handleQlAdjustmentChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQlAdjustment(capped);
  };

  const handleQlCreditChange = (text: string) => {
    const cleaned = maskAmountInput(text); // allow both positive and negative
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQlCredit(capped);
  };

  const handleQuickLogSave = async () => {
    if (!qlGemId) return;
    const gem = qlGem;
    const nonFinancial = gem?.is_financial === 0;
    const logDate = qlDate || format(new Date(), 'yyyy-MM-dd');
    setPeriodStatuses(prev => ({ ...prev, [qlGemId]: qlStatus }));
    if (qlStatus === null) {
      // No Log Transaction: ±Amount × ±Qty
      if (!nonFinancial) {
        const unitAmt = roundCurrency(parseFloat(qlAdjustment) || 0);
        const noLogQty = roundCurrency(parseFloat(qlNoLogQty) || 1);
        const noLogTotal = roundCurrency(multiplyAndRound(unitAmt, noLogQty));
        const notes = qlNotes.trim();
        if (noLogTotal !== 0 || notes) {
          await upsertGemLog(qlGemId, logDate, noLogTotal, qlNotes, 'cleared', noLogQty, 0, 0, unitAmt, 0, 0, 0);
          await upsertCreditLog(qlGemId, logDate, parseFloat(qlCredit) || 0);
        } else if ((parseFloat(qlCredit) || 0) !== 0) {
          await deleteStatusLogForDate(qlGemId, logDate);
          await upsertCreditLog(qlGemId, logDate, parseFloat(qlCredit) || 0);
        } else {
          await deleteGemLogForDate(qlGemId, logDate);
        }
      } else {
        await deleteGemLogForDate(qlGemId, logDate);
      }
    } else if (nonFinancial) {
      if (qlStatus === 'missed') {
        // Save user-entered notes verbatim; display falls back to localized
        // "No Reading Logged" only when notes is empty.
        await upsertGemLog(qlGemId, logDate, 0, qlNotes, 'missed', 0, 0, 0, 0, 0, 0, 0);
      } else {
        const v1 = parseInt(qlVal1) || 0;
        const v2 = parseInt(qlVal2) || 0;
        await upsertGemLog(qlGemId, logDate, 0, qlNotes, 'completed', 0, 0, 0, 0, v1, v2, 0);
      }
      // Credit only allowed for measurement gems where Ch1 is active and Ch2 is NOT
      if (gem?.ch1_enabled !== 0 && gem?.ch2_enabled === 0) {
        const credit = parseFloat(qlCredit) || 0;
        await upsertCreditLog(qlGemId, logDate, credit);
      }
      if (gem?.gem_uuid) await cancelGemNotification(gem.gem_uuid);
    } else if (qlStatus === 'completed') {
      // Done: ±Amount × ±Qty — adjustment removed
      const amount = parseFloat(qlAmount) || 0;
      const qty = parseFloat(qlQuantity) || 1;
      const credit = parseFloat(qlCredit) || 0;
      const total = roundCurrency(multiplyAndRound(amount, qty));
      await upsertGemLog(qlGemId, logDate, total, qlNotes, qlStatus, qty, 0, 0, 0, 0, 0, 0);
      await upsertCreditLog(qlGemId, logDate, credit);
      if (gem?.gem_uuid) await cancelGemNotification(gem.gem_uuid);
    } else {
      // Missed: ±Amount × ±Qty — adjustment removed
      const pAmt = parseFloat(qlPenaltyAmount) || 0;
      const pQty = parseFloat(qlPenaltyQuantity) || 1;
      const total = roundCurrency(multiplyAndRound(pAmt, pQty));
      await upsertGemLog(qlGemId, logDate, total, qlNotes, qlStatus, 0, pAmt, pQty, 0, 0, 0, 0);
      await upsertCreditLog(qlGemId, logDate, parseFloat(qlCredit) || 0);
      if (gem?.gem_uuid) await cancelGemNotification(gem.gem_uuid);
    }
    setShowQuickLog(false);
    if (selectedHouseId) loadHouseData(selectedHouseId);
  };

  const handleSelectHouse = useCallback((id: number) => {
    setSelectedHouse(id);
    loadHouseData(id);
    setSearchQuery('');
    setGemEditMode(false);
  }, [setSelectedHouse, loadHouseData]);

  const handleAddHouse = async () => {
    if (!houseName.trim()) return;
    setCreating(true);
    try {
      const h = await createHouseAction(houseName.trim(), houseTheme, houseDescription.trim());
      if (!h) { Alert.alert('Error', 'Maximum 15 houses reached.'); }
      else { setShowAddHouse(false); setHouseName(''); setHouseDescription(''); setHouseTheme(0); }
    } finally { setCreating(false); }
  };

  const handleDeleteHouse = () => {
    if (!selectedHouseId) return;
    setShowDeleteHouseModal(true);
  };

  const confirmDeleteHouse = async () => {
    if (!selectedHouseId) return;
    const result = await deleteHouseAction(selectedHouseId);
    if (!result.success) {
      setAlertMsg({ title: t('dp.cannot_delete', { defaultValue: 'Cannot Delete' }), message: result.message });
    }
  };

  const openHouseInfo = (house: House) => {
    setInfoHouse(house);
    setEditName(house.name);
    setEditDescription(house.description || '');
    setEditTheme(house.theme_index);
    setEditMode(false);
    setShowHouseInfo(true);
  };

  const handleSaveHouseEdit = async () => {
    if (!infoHouse || !editName.trim()) return;
    setSaving(true);
    try {
      await updateHouseAction(infoHouse.id, editName.trim(), editTheme, editDescription.trim());
      await refreshHouses();
      setInfoHouse({ ...infoHouse, name: editName.trim(), description: editDescription.trim(), theme_index: editTheme });
      setEditMode(false);
    } finally {
      setSaving(false);
    }
  };

  const selectedHouse = houses.find(h => h.id === selectedHouseId);

  // Calculate next available house ID (smallest available index)
  const getNextHouseId = useCallback(() => {
    const ids = houses.map(h => h.id);
    for (let i = 1; i <= 15; i++) {
      if (!ids.includes(i)) return i;
    }
    return houses.length + 1;
  }, [houses]);

  // Dynamic styles based on theme
  const dynamicStyles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg.primary },
    loadingContainer: { flex: 1, backgroundColor: colors.bg.primary, alignItems: 'center', justifyContent: 'center', gap: 12 },
    loadingText: { color: colors.text.secondary, fontSize: 14 },
    appTitle: { color: colors.text.primary, fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
    integrityWarning: { color: colors.status.warning, fontSize: 11, marginTop: 2 },
    houseTabName: { color: colors.text.primary, fontSize: 13, fontWeight: '700', marginTop: 2, maxWidth: 120 },
    addHouseTab: {
      width: 64, height: 64, borderRadius: 12, backgroundColor: colors.bg.card,
      borderWidth: 1, borderColor: colors.border.subtle, alignItems: 'center', justifyContent: 'center',
      borderStyle: 'dashed',
    },
    addHouseText: { color: colors.text.secondary, fontSize: 22, lineHeight: 26 },
    addHouseLabel: { color: colors.text.tertiary, fontSize: 10, fontWeight: '600' },
    houseBar: {
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      paddingHorizontal: 20, paddingVertical: 8,
      borderBottomWidth: 1, borderBottomColor: colors.border.subtle,
    },
    houseBarTitle: { color: colors.text.primary, fontSize: 14, fontWeight: '700' },
    houseBarCount: { color: colors.text.tertiary, fontSize: 12, fontWeight: '400' },
    houseBarBtn: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.bg.card },
    houseBarBtnText: { color: colors.text.secondary, fontSize: 12, fontWeight: '600' },
    houseBarBtnDanger: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.status.error + '18' },
    houseBarBtnDangerText: { color: colors.status.error, fontSize: 12, fontWeight: '600' },
    searchRow: {
      flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 8, marginBottom: 4,
      backgroundColor: colors.bg.card, borderRadius: 12,
      borderWidth: 1, borderColor: colors.border.subtle,
      paddingHorizontal: 12,
    },
    searchInput: { flex: 1, paddingVertical: 10, color: colors.text.primary, fontSize: 14 },
    searchCount: { color: colors.text.tertiary, fontSize: 12, paddingLeft: 8 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 40 },
    emptyTitle: { color: colors.text.primary, fontSize: 20, fontWeight: '700' },
    emptyText: { color: colors.text.secondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
    emptyBtn: { marginTop: 12, backgroundColor: colors.bar.fill, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 12 },
    emptyBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
    emptyGems: { alignItems: 'center', paddingTop: 60, gap: 8 },
    emptyGemEmoji: { fontSize: 40 },
    emptyGemText: { color: colors.text.secondary, fontSize: 14 },
    modalBg: { flex: 1, backgroundColor: colors.bg.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalBox: { backgroundColor: colors.bg.tertiary, borderRadius: 20, padding: 24, gap: 14, width: '100%', maxWidth: 500, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 20, elevation: 14 },
    modalTitle: { color: colors.text.primary, fontSize: 18, fontWeight: '800' },
    input: {
      backgroundColor: colors.bg.card, borderRadius: 12,
      paddingHorizontal: 16, paddingVertical: 14, color: colors.text.primary,
      fontSize: 16, borderWidth: 1, borderColor: colors.border.base,
    },
    themeLabel: { color: colors.text.secondary, fontSize: 13, fontWeight: '600' },
    cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: colors.bg.card, alignItems: 'center' },
    cancelBtnText: { color: colors.text.secondary, fontWeight: '600', fontSize: 15 },
    exportAllBtn: {
      width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.bg.card,
    },
    infoIconBtn: {
      width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border.subtle,
    },
    infoIconText: { color: colors.text.secondary, fontSize: 12, fontWeight: '600' },
    infoModalContent: { gap: 16 },
    infoLabel: { color: colors.text.tertiary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 },
    infoValue: { color: colors.text.primary, fontSize: 16, fontWeight: '500', marginTop: 4 },
    infoDescription: { color: colors.text.secondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
    editBtn: { paddingVertical: 12, borderRadius: 10, backgroundColor: colors.bg.card, alignItems: 'center' },
    editBtnText: { color: colors.text.primary, fontWeight: '600', fontSize: 14 },
  });

  if (loading) {
    return (
      <View style={dynamicStyles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.bar.fill} />
        <Text style={dynamicStyles.loadingText}>{t('dp.loading')}</Text>
      </View>
    );
  }

  return (
    <>
    <SafeAreaView style={dynamicStyles.screen} edges={['left', 'right']}>
      {/* Header — extracted to HomeHeader component */}
      <HomeHeader
        walletBalance={wallet.balance}
        walletReserved={wallet.reserved}
        hasHouses={houses.length > 0}
        exportingAll={exportingAll}
        onExportAll={handleExportAll}
        dbIntegrity={dbIntegrity}
        paddingTop={Math.max(insets.top, 20) + 8}
        colors={colors}
      />

      {/* House Tabs — dim when search is focused */}
      <View style={{ opacity: isSearchFocused ? 0.3 : 1 }} pointerEvents={isSearchFocused ? 'none' : 'box-none'}>
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={true} 
        persistentScrollbar={true}
        style={styles.houseTabs} 
        contentContainerStyle={styles.houseTabsContent}
        indicatorStyle="white"
      >
        {houses.map(h => {
          const theme = THEMES[h.theme_index] ?? THEMES[0];
          const isSelected = h.id === selectedHouseId;
          return (
            <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TouchableOpacity
                testID={`house-tab-${h.id}`}
                onPress={() => handleSelectHouse(h.id)}
                style={[styles.houseTab, isSelected && { borderColor: theme.accent }]}
              >
                <LinearGradient
                  colors={isSelected ? [theme.gradientStart, theme.gradientEnd] : [colors.bg.card, colors.bg.secondary]}
                  style={styles.houseTabGrad}
                >
                  <View style={styles.houseTabHeader}>
                    <Text style={styles.houseTabNum}>#{String(h.id).padStart(2, '0')}</Text>
                    <Text
                      testID={`house-gem-count-${h.id}`}
                      style={[dynamicStyles.houseTabName, { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.55)', marginTop: 0, maxWidth: undefined }]}
                      numberOfLines={1}
                    >
                      {(houseGemCounts[h.id] ?? 0)}/50
                    </Text>
                    <TouchableOpacity
                      testID={`house-info-${h.id}`}
                      style={[dynamicStyles.infoIconBtn, styles.infoIconFixed]}
                      onPress={() => openHouseInfo(h)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={dynamicStyles.infoIconText}>i</Text>
                    </TouchableOpacity>
                  </View>
                  <Text 
                    style={[dynamicStyles.houseTabName, isSelected && { color: theme.accent }]} 
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {h.name}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          );
        })}
        {houses.length < 15 && (
          <TouchableOpacity
            testID="add-house-btn"
            style={dynamicStyles.addHouseTab}
            onPress={() => setShowAddHouse(true)}
          >
            <Text style={dynamicStyles.addHouseText}>+</Text>
            <Text style={dynamicStyles.addHouseLabel}>{t('dp.new_tab')}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
      </View>

      {/* House Actions Bar */}
      {selectedHouse && (
        <View style={dynamicStyles.houseBar}>
          <View style={{ flex: 1, marginRight: 8, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: isSearchFocused ? 0.3 : 1 }} pointerEvents={isSearchFocused ? 'none' : 'auto'}>
            <Text style={dynamicStyles.houseBarTitle} numberOfLines={1} ellipsizeMode="tail">
              {selectedHouse.name}
              <Text style={dynamicStyles.houseBarCount}> · {localGems.length}/50</Text>
            </Text>
          </View>
          <View style={styles.houseBarActions}>
            {/* Sort button — always active, sorts global search results too */}
            <TouchableOpacity
              testID="sort-btn"
              onPress={() => setShowSortModal(true)}
              style={[dynamicStyles.houseBarBtn, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}
            >
              <Feather name="sliders" size={12} color={colors.text.secondary} />
              <Text style={dynamicStyles.houseBarBtnText}>{sortDir === 'asc' ? '↑' : '↓'}</Text>
            </TouchableOpacity>
            {/* Edit / Report / Delete — dim and disable when search is focused */}
            <View style={{ flexDirection: 'row', gap: 6, opacity: isSearchFocused ? 0.3 : 1 }} pointerEvents={isSearchFocused ? 'none' : 'auto'}>
              <TouchableOpacity
                testID="gem-edit-mode-btn"
                onPress={() => setGemEditMode(v => !v)}
                style={[dynamicStyles.houseBarBtn, gemEditMode && { backgroundColor: THEMES[selectedHouse.theme_index ?? 0].accent + '30' }]}
              >
                <Text style={[dynamicStyles.houseBarBtnText, gemEditMode && { color: THEMES[selectedHouse.theme_index ?? 0].accent }]}>
                  {gemEditMode ? t('dp.done') : t('dp.edit')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="view-house-report-btn"
                onPress={() => router.push(`/house/${selectedHouseId}/report`)}
                style={dynamicStyles.houseBarBtn}
              >
                <Text style={dynamicStyles.houseBarBtnText}>{t('dp.report')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="delete-house-btn" onPress={handleDeleteHouse} style={dynamicStyles.houseBarBtnDanger}>
                <Text style={dynamicStyles.houseBarBtnDangerText}>{t('dp.delete')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Search Bar — universal when focused */}
      {selectedHouseId && (
        <View style={dynamicStyles.searchRow}>
          <TextInput
            testID="gem-search-input"
            style={[dynamicStyles.searchInput, { flex: 1 }]}
            placeholder={t('dp.universal_search_placeholder')}
            placeholderTextColor={colors.text.tertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onFocus={handleSearchFocus}
          />
          {(isSearchFocused || searchQuery.length > 0) ? (
            <TouchableOpacity testID="search-clear-btn" onPress={handleSearchClear} style={{ padding: 8 }}>
              <Feather name="x" size={16} color={colors.text.tertiary} />
            </TouchableOpacity>
          ) : null}
          {searchQuery.length > 0 && (
            <Text style={dynamicStyles.searchCount}>
              {isSearchFocused ? sortedGlobalGems.length : sortedGems.length}
            </Text>
          )}
        </View>
      )}

      {/* Gem List or Empty State */}
      {!selectedHouseId ? (
        <View style={dynamicStyles.emptyState}>
          <EmptyHouseIcon size={100} color={colors.text.muted} />
          <Text style={dynamicStyles.emptyTitle}>{t('dp.vault_empty')}</Text>
          <Text style={dynamicStyles.emptyText}>{t('dp.vault_hint')}</Text>
          <TouchableOpacity testID="add-first-house-btn" style={dynamicStyles.emptyBtn} onPress={() => setShowAddHouse(true)}>
            <Text style={dynamicStyles.emptyBtnText}>{t('dp.create_house')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          testID="gem-list"
          data={isSearchFocused ? sortedGlobalGems : sortedGems}
          keyExtractor={g => String(g.id)}
          contentContainerStyle={styles.gemList}
          showsVerticalScrollIndicator={true}
          persistentScrollbar={true}
          indicatorStyle="white"
          ListEmptyComponent={
            <View style={dynamicStyles.emptyGems}>
              <Text style={dynamicStyles.emptyGemEmoji}>{isSearchFocused ? '🔍' : (searchQuery ? '🔍' : '💎')}</Text>
              <Text style={dynamicStyles.emptyGemText}>
                {isSearchFocused && !searchQuery
                  ? t('dp.universal_search_placeholder')
                  : searchQuery
                    ? `No gems match "${searchQuery}"`
                    : 'No Gems in this House yet.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const globalItem = item as GemWithHouse;
            const cardTheme = isSearchFocused ? (globalItem.house_theme_index ?? 0) : (selectedHouse?.theme_index ?? 0);
            return (
              <View>
                <GemCard
                  gem={item}
                  themeIndex={cardTheme}
                  onPress={() => router.push(`/gem/${item.id}`)}
                  periodStatus={displayStatuses[item.id] ?? null}
                  colors={colors}
                  inEditMode={isSearchFocused ? false : gemEditMode}
                  onPin={handlePin}
                  onMoveUp={handleMoveUp}
                  onMoveDown={handleMoveDown}
                  onPenPress={handlePenPress}
                  timeNow={timeNow}
                  lastLogDate={lastLogDates[item.id] ?? null}
                  todaySteps={stepCounts[item.id]?.steps}
                  todayTimeMin={stepCounts[item.id]?.timeMin}
                />
                {isSearchFocused && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 16, marginTop: 4, marginBottom: 4 }}>
                    <Feather name="home" size={10} color={THEMES[cardTheme].accent} />
                    <Text style={{ fontSize: 11, color: THEMES[cardTheme].accent, fontWeight: '600' }}>
                      {`${t('gn.house')} #${String(item.house_id).padStart(2, '0')} · ${globalItem.house_name}`}
                    </Text>
                  </View>
                )}
              </View>
            );
          }}
        />
      )}

      {/* FAB */}
      {selectedHouseId && localGems.length < 50 && (
        <TouchableOpacity
          testID="add-gem-fab"
          style={[styles.fab, { backgroundColor: THEMES[selectedHouse?.theme_index ?? 0].accent }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push(`/gem/new?houseId=${selectedHouseId}`);
          }}
        >
          <Text style={styles.fabText}>{t('dp.add_gem')}</Text>
        </TouchableOpacity>
      )}

      {/* Sort Modal */}
      <Modal visible={showSortModal} transparent animationType="slide" onRequestClose={() => setShowSortModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
          <View testID="sort-modal" style={{ backgroundColor: colors.bg.tertiary, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 12, paddingBottom: modalBottomLift, gap: 6, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.3, shadowRadius: 16, elevation: 10 }}>
            {/* Drag handle pill */}
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', marginBottom: 12 }} />
            <Text style={{ color: colors.text.primary, fontSize: 16, fontWeight: '700', marginBottom: 8 }}>{t('dp.sort')}</Text>
            {(isSearchFocused ? SORT_KEYS_SEARCH : SORT_KEYS).map(key => (
              <TouchableOpacity
                key={key}
                testID={`sort-option-${key}`}
                onPress={() => {
                  if (sortField === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
                  else { setSortField(key); setSortDir('asc'); }
                  setShowSortModal(false);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10, backgroundColor: sortField === key ? colors.accent + '22' : 'transparent' }}
              >
                <Text style={{ color: sortField === key ? colors.bar.fill : colors.text.secondary, fontSize: 14, fontWeight: sortField === key ? '700' : '400' }}>
                  {t(`dp.sort_${key}`)}
                </Text>
                {sortField === key && <Text style={{ color: colors.bar.fill, fontSize: 14 }}>{sortDir === 'asc' ? '↑' : '↓'}</Text>}
              </TouchableOpacity>
            ))}
            <TouchableOpacity testID="close-sort-modal" onPress={() => setShowSortModal(false)} style={{ marginTop: 8, paddingVertical: 13, borderRadius: 12, backgroundColor: colors.bg.card, alignItems: 'center' }}>
              <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>{t('dp.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Quick-Log Modal (pencil pen icon — matches Calendar log entry) */}
      <Modal visible={showQuickLog} transparent animationType="slide" onRequestClose={() => setShowQuickLog(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={{ flex: 1, backgroundColor: colors.bg.overlay, justifyContent: 'flex-end' }}>
            {/* Outer wrapper sizes to content (not full-height) — matches CalendarAudit modalBox */}
            <View style={{ backgroundColor: colors.bg.tertiary, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '87%', paddingBottom: modalBottomLift, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.3, shadowRadius: 16, elevation: 10 }}>
            <ScrollView
              testID="quick-log-modal"
              contentContainerStyle={{ padding: 24, paddingTop: 12, gap: 12 }}
              keyboardShouldPersistTaps="handled"
            >
              {/* Drag handle pill */}
              <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', marginBottom: 8 }} />
              <Text style={{ color: colors.text.primary, fontSize: 16, fontWeight: '700' }}>
                {t('ca.log_title')} — {qlDate ? formatDateWith12h(qlDate) : format(new Date(), 'MMM d, yyyy')}
              </Text>
              {qlGemId && qlGem ? (
                  <Text style={{ color: colors.text.secondary, fontSize: 13 }}>
                    {t('ca.gem_prefix')}: <Text style={{ color: THEMES[selectedHouse?.theme_index ?? 0].accent, fontWeight: '700' }}>{qlGem.name}</Text>
                  </Text>
              ) : null}

              {/* Status selector */}
              <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 }}>{t('ca.status_label')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {([
                  { key: null, label: t('ca.clear'), color: '#888', bg: '#888' },
                  { key: 'completed', label: t('ca.done'), color: '#22C55E', bg: '#22C55E' },
                  { key: 'missed', label: t('ca.missed'), color: '#EF4444', bg: '#EF4444' },
                ] as const).map(({ key, label, color: btnColor, bg }) => {
                  const isSelected = qlStatus === key;
                  return (
                    <TouchableOpacity
                      key={String(key)}
                      testID={`ql-status-${key === null ? 'clear' : key}`}
                      onPress={() => setQlStatus(key)}
                      style={{ flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center',
                        borderWidth: isSelected ? 2 : 1, borderColor: isSelected ? bg : btnColor + '60',
                        backgroundColor: isSelected ? bg : 'transparent' }}
                    >
                      <Text style={{ color: isSelected ? '#fff' : btnColor, fontSize: 12, fontWeight: '800' }}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Done fields */}
              {qlStatus === 'completed' && (
                <>
                  {/* Non-financial: val1/val2 inputs */}
                  {qlGem?.is_financial === 0 ? (
                    <>
                      {qlGem?.ch1_enabled !== 0 && (
                        <>
                          <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            {qlGem?.ch1_label || t('ca.channel_1_default')}
                          </Text>
                          <TextInput
                            testID="ql-val1-input"
                            style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: colors.border.base }}
                            placeholder={t('ca.enter_ph', { label: qlGem?.ch1_label || t('ca.channel_1_default') })}
                            placeholderTextColor={colors.text.tertiary}
                            value={qlVal1}
                            onChangeText={v => {
                              const c = maskAmountInput(v);
                              const num = parseFloat(c) || 0;
                              const capped = Math.abs(num) > 1_000_000_000 ? (num < 0 ? String(-1_000_000_000) : String(1_000_000_000)) : c;
                              setQlVal1(capped);
                            }}
                            keyboardType="numeric"
                          />
                        </>
                      )}
                      {qlGem?.ch2_enabled !== 0 && (
                        <>
                          <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            {qlGem?.ch2_label || t('ca.channel_2_default')}
                          </Text>
                          <TextInput
                            testID="ql-val2-input"
                            style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: '#0891b2' }}
                            placeholder={t('ca.enter_ph', { label: qlGem?.ch2_label || t('ca.channel_2_default') })}
                            placeholderTextColor={colors.text.tertiary}
                            value={qlVal2}
                            onChangeText={v => {
                              const c = maskAmountInput(v);
                              const num = parseFloat(c) || 0;
                              const capped = Math.abs(num) > 1_000_000_000 ? (num < 0 ? String(-1_000_000_000) : String(1_000_000_000)) : c;
                              setQlVal2(capped);
                            }}
                            keyboardType="numeric"
                          />
                        </>
                      )}
                      {/* Credits — MOVED outside Done block; shown for all statuses below */}
                    </>
                  ) : (
                    <>
                  <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600' }}>{t('dp.penalty_amt')} ({getCurrencySymbol()})</Text>
                  <TextInput
                    testID="ql-amount-input"
                    style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: colors.border.base }}
                    placeholder="100.00 or -100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={qlAmount}
                    onChangeText={handleQlAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600' }}>{t('dp.penalty_qty')}</Text>
                  <TextInput
                    testID="ql-quantity-input"
                    style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: colors.border.base }}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={qlQuantity}
                    onChangeText={handleQlQuantityChange}
                    keyboardType="numeric"
                  />
                    </>
                  )}
                </>
              )}

              {/* Missed fields */}
              {qlStatus === 'missed' && (
                <>
                  {/* Non-financial missed: just show "No Reading Logged" */}
                  {qlGem?.is_financial === 0 ? (
                    <View style={{ backgroundColor: '#EF444412', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#EF444430' }}>
                      <Text style={{ color: '#EF4444', fontWeight: '700', textAlign: 'center' }}>{t('ca.no_reading_logged')}</Text>
                      <Text style={{ color: colors.text.tertiary, fontSize: 11, textAlign: 'center', marginTop: 4 }}>{t('ca.no_reading_desc')}</Text>
                    </View>
                  ) : (
                    <>
                  <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600' }}>{t('dp.penalty_amt')}</Text>
                  <TextInput
                    testID="ql-penalty-amount-input"
                    style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: colors.border.base }}
                    placeholder="100.00 or -100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={qlPenaltyAmount}
                    onChangeText={handleQlPenaltyAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600' }}>{t('dp.penalty_qty')}</Text>
                  <TextInput
                    testID="ql-penalty-quantity-input"
                    style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: '#EF444440' }}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={qlPenaltyQuantity}
                    onChangeText={handleQlPenaltyQuantityChange}
                    keyboardType="numeric"
                  />
                    </>
                  )}
                </>
              )}

              {/* No Log mode — ±Amount + ±Quantity */}
              {qlStatus === null && qlGem?.is_financial !== 0 && (
                <>
                  <Text style={{ color: '#60A5FA', fontSize: 12, fontWeight: '600' }}>{t('dp.adjustment')}</Text>
                  <TextInput
                    testID="ql-adjustment-input"
                    style={{ backgroundColor: '#60A5FA0D', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: '#60A5FA40' }}
                    placeholder="100.00 or -100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={qlAdjustment}
                    onChangeText={handleQlAdjustmentChange}
                    keyboardType="numeric"
                  />
                  <Text style={{ color: '#60A5FA', fontSize: 12, fontWeight: '600' }}>{t('dp.quantity')}</Text>
                  <TextInput
                    testID="ql-nolog-qty-input"
                    style={{ backgroundColor: '#60A5FA0D', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: '#60A5FA40' }}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={qlNoLogQty}
                    onChangeText={v => {
                      const c = maskAmountInput(v);
                      const n = parseFloat(c) || 0;
                      setQlNoLogQty(Math.abs(n) > 1_000_000_000 ? (n < 0 ? '-1000000000' : '1000000000') : c);
                    }}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Credits — measurement gem (single-channel) — all statuses (mirrors CalendarAudit) */}
              {qlGem?.is_financial === 0 && qlGem?.ch1_enabled !== 0 && qlGem?.ch2_enabled === 0 && (
                <>
                  <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('gn.label_credits_measurement')}</Text>
                  <TextInput
                    testID="ql-meas-credit-input"
                    style={{ backgroundColor: '#0891b214', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: '#0891b2', fontSize: 15, borderWidth: 1, borderColor: '#0891b260' }}
                    placeholder="0.00"
                    placeholderTextColor="#0891b280"
                    value={qlCredit}
                    onChangeText={handleQlCreditChange}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Credit Amount — ALL financial statuses */}
              {qlGem?.is_financial !== 0 && (
                <>
                  <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('gn.label_credit_amount_financial')} ({getCurrencySymbol()})</Text>
                  <TextInput
                    testID="ql-credit-input"
                    style={{ backgroundColor: '#0891b214', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: '#0891b2', fontSize: 15, borderWidth: 1, borderColor: '#0891b260' }}
                    placeholder="0.00"
                    placeholderTextColor="#0891b280"
                    value={qlCredit}
                    onChangeText={handleQlCreditChange}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Entry Preview — Done */}
              {qlStatus === 'completed' && qlGem?.is_financial !== 0 && (() => {
                const a = parseFloat(qlAmount) || 0;
                const q = parseFloat(qlQuantity) || 1;
                const total = roundCurrency(multiplyAndRound(a, q));
                const cr = parseFloat(qlCredit) || 0;
                const netBal = roundCurrency(cr - total);
                const totalColor = total > 0 ? '#22C55E' : total < 0 ? '#EF4444' : colors.text.secondary;
                const netColor = netBal >= 0 ? '#22C55E' : '#EF4444';
                return (
                  <View style={{ backgroundColor: total > 0 ? '#22C55E12' : total < 0 ? '#EF444412' : colors.bg.card, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : colors.border.subtle }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('dp.calc_preview')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>{getCurrencySymbol()}{a.toFixed(2)} × {q}</Text>
                      <Text style={{ color: totalColor, fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{getCurrencySymbol()}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: '#22C55E30' }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 11 }}>{t('ca.net_balance')}</Text>
                      <Text style={{ color: netColor, fontSize: 13, fontWeight: '700' }}>{netBal < 0 ? '-' : ''}{getCurrencySymbol()}{Math.abs(netBal).toFixed(2)}</Text>
                    </View>
                  </View>
                );
              })()}

              {/* Entry Preview — Missed */}
              {qlStatus === 'missed' && qlGem?.is_financial !== 0 && (() => {
                const pA = parseFloat(qlPenaltyAmount) || 0;
                const pQ = parseFloat(qlPenaltyQuantity) || 1;
                const total = roundCurrency(multiplyAndRound(pA, pQ));
                const cr = parseFloat(qlCredit) || 0;
                const netBal = roundCurrency(cr - total);
                const totalColor = total > 0 ? '#22C55E' : total < 0 ? '#EF4444' : colors.text.secondary;
                const netColor = netBal >= 0 ? '#22C55E' : '#EF4444';
                return (
                  <View style={{ backgroundColor: total > 0 ? '#22C55E12' : total < 0 ? '#EF444412' : colors.bg.card, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : colors.border.subtle }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('dp.penalty_preview')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>{getCurrencySymbol()}{pA.toFixed(2)} × {pQ}</Text>
                      <Text style={{ color: totalColor, fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{getCurrencySymbol()}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: '#EF444430' }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 11 }}>{t('ca.net_balance')}</Text>
                      <Text style={{ color: netColor, fontSize: 13, fontWeight: '700' }}>{netBal < 0 ? '-' : ''}{getCurrencySymbol()}{Math.abs(netBal).toFixed(2)}</Text>
                    </View>
                  </View>
                );
              })()}

              {/* Entry Preview — No Log */}
              {qlStatus === null && qlGem?.is_financial !== 0 && (() => {
                const unitAmt = parseFloat(qlAdjustment) || 0;
                const qty = parseFloat(qlNoLogQty) || 1;
                const total = roundCurrency(multiplyAndRound(unitAmt, qty));
                const cr = parseFloat(qlCredit) || 0;
                const netBal = roundCurrency(cr - total);
                const totalColor = total > 0 ? '#22C55E' : total < 0 ? '#EF4444' : '#60A5FA';
                const netColor = netBal >= 0 ? '#22C55E' : '#EF4444';
                return (
                  <View style={{ backgroundColor: total > 0 ? '#22C55E12' : total < 0 ? '#EF444412' : '#60A5FA12', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : '#60A5FA30' }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.off_day_label')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>{getCurrencySymbol()}{unitAmt.toFixed(2)} × {qty}</Text>
                      <Text style={{ color: totalColor, fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{getCurrencySymbol()}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : '#60A5FA30' }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 11 }}>{t('ca.net_balance')}</Text>
                      <Text style={{ color: netColor, fontSize: 13, fontWeight: '700' }}>{netBal < 0 ? '-' : ''}{getCurrencySymbol()}{Math.abs(netBal).toFixed(2)}</Text>
                    </View>
                  </View>
                );
              })()}
              <TextInput
                testID="ql-notes-input"
                style={{ backgroundColor: colors.bg.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text.primary, fontSize: 15, borderWidth: 1, borderColor: colors.border.base }}
                placeholder={t('dp.notes')}
                placeholderTextColor={colors.text.tertiary}
                value={qlNotes}
                onChangeText={setQlNotes}
                maxLength={30}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity testID="ql-cancel-btn" onPress={() => setShowQuickLog(false)} style={{ flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: colors.bg.card }}>
                  <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>{t('dp.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="ql-save-btn" onPress={handleQuickLogSave} disabled={!qlGemId} style={{ flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: qlGemId ? THEMES[selectedHouse?.theme_index ?? 0].accent : colors.bg.card }}>
                  <Text style={{ color: '#000', fontWeight: '700' }}>{t('dp.save')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
            </View>{/* end content wrapper */}
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal visible={showAddHouse} transparent animationType="slide" onRequestClose={() => { setShowAddHouse(false); setHouseName(''); setHouseDescription(''); setHouseTheme(0); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={dynamicStyles.modalBg}>
            <View style={dynamicStyles.modalBox}>
              {/* House Index Badge */}
              <View style={styles.houseIndexBadge}>
                <LinearGradient colors={[THEMES[houseTheme].gradientStart, THEMES[houseTheme].gradientEnd]} style={styles.houseIndexGrad}>
                  <Text style={styles.houseIndexText}>{t('gn.house_badge', { n: String(getNextHouseId()).padStart(2, '0') })}</Text>
                </LinearGradient>
              </View>
              <Text style={dynamicStyles.modalTitle}>{t('dp.new_house')}</Text>
              <View>
                <TextInput
                  testID="house-name-input"
                  style={dynamicStyles.input}
                  placeholder={t('dp.house_name_ph')}
                  placeholderTextColor={colors.text.tertiary}
                  value={houseName}
                  onChangeText={setHouseName}
                  maxLength={21}
                  autoFocus
                />
                <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{houseName.length}/21</Text>
              </View>
              <View>
                <TextInput
                  testID="house-description-input"
                  style={[dynamicStyles.input, { minHeight: 80, textAlignVertical: 'top' }]}
                  placeholder={t('dp.desc_ph')}
                  placeholderTextColor={colors.text.tertiary}
                  value={houseDescription}
                  onChangeText={setHouseDescription}
                  maxLength={150}
                  multiline
                  numberOfLines={3}
                />
                <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{houseDescription.length}/150</Text>
              </View>
              <Text style={dynamicStyles.themeLabel}>{t('dp.choose_theme')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator keyboardShouldPersistTaps="always" style={{ marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {THEMES.map(th => (
                    <TouchableOpacity
                      key={th.id}
                      testID={`theme-${th.id}`}
                      onPress={() => setHouseTheme(th.id)}
                      style={[styles.themeChip, houseTheme === th.id && styles.themeChipSelected]}
                    >
                      <LinearGradient colors={[th.gradientStart, th.gradientEnd]} style={styles.themeChipGrad}>
                        <Text style={styles.themeChipText}>{t(`dp.theme_${th.id}`, { defaultValue: th.name })}</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
              <View style={styles.modalBtns}>
                <TouchableOpacity testID="cancel-house-btn" style={dynamicStyles.cancelBtn} onPress={() => setShowAddHouse(false)}>
                  <Text style={dynamicStyles.cancelBtnText}>{t('dp.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="create-house-btn"
                  style={[styles.confirmBtn, { backgroundColor: THEMES[houseTheme].accent }]}
                  onPress={handleAddHouse}
                  disabled={creating}
                >
                  {creating ? <ActivityIndicator color="#000" /> : <Text style={styles.confirmBtnText}>{t('dp.create')}</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* House Info Modal */}
      <Modal visible={showHouseInfo} transparent animationType="fade" onRequestClose={() => setShowHouseInfo(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: colors.bg.tertiary, borderRadius: 24, padding: 20, width: '100%', maxWidth: 500, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 20, elevation: 14 }} onStartShouldSetResponder={() => true}>
              {infoHouse && (
                <>
                  {/* House Index Badge */}
                  <View style={styles.houseIndexBadge}>
                    <LinearGradient 
                      colors={[THEMES[editMode ? editTheme : infoHouse.theme_index].gradientStart, THEMES[editMode ? editTheme : infoHouse.theme_index].gradientEnd]} 
                      style={styles.houseIndexGrad}
                    >
                      <Text style={styles.houseIndexText}>{t('gn.house_badge', { n: String(infoHouse.id).padStart(2, '0') })}</Text>
                    </LinearGradient>
                  </View>
                  {/* Gem-count chip — directly below the house number badge */}
                  <Text testID={`house-info-gem-count-${infoHouse.id}`} style={{ color: colors.text.tertiary, fontSize: 12, fontWeight: '600', marginTop: 6, marginBottom: 4 }}>
                    {t('dp.gem_count_chip', {
                      n: houseGemCounts[infoHouse.id] ?? 0,
                      max: 50,
                      defaultValue: `${houseGemCounts[infoHouse.id] ?? 0}/50 gems`,
                    })}
                  </Text>
                  
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <Text style={dynamicStyles.modalTitle}>
                      {editMode ? t('dp.edit_house') : t('dp.house_info')}
                    </Text>
                    <TouchableOpacity
                      testID="close-house-info-btn"
                      onPress={() => setShowHouseInfo(false)}
                      style={{ padding: 4 }}
                    >
                      <Text style={{ color: colors.text.tertiary, fontSize: 20 }}>×</Text>
                    </TouchableOpacity>
                  </View>

                    {editMode ? (
                      <View style={{ gap: 12 }}>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>{t('dp.name')}</Text>
                          <TextInput
                            testID="edit-house-name-input"
                            style={dynamicStyles.input}
                            value={editName}
                            onChangeText={setEditName}
                            placeholder={t('dp.house_name_ph')}
                            placeholderTextColor={colors.text.tertiary}
                            maxLength={21}
                          />
                          <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{editName.length}/21</Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>{t('dp.desc')}</Text>
                          <TextInput
                            testID="edit-house-description-input"
                            style={[dynamicStyles.input, { minHeight: 50, textAlignVertical: 'top' }]}
                            value={editDescription}
                            onChangeText={setEditDescription}
                            placeholder={t('dp.desc_ph')}
                            placeholderTextColor={colors.text.tertiary}
                            maxLength={150}
                            multiline
                            numberOfLines={2}
                          />
                          <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{editDescription.length}/150</Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>{t('dp.theme')}</Text>
                          <ScrollView horizontal showsHorizontalScrollIndicator keyboardShouldPersistTaps="always" style={{ marginTop: 8 }}>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              {THEMES.map(th => (
                                <TouchableOpacity
                                  key={th.id}
                                  testID={`edit-theme-${th.id}`}
                                  onPress={() => setEditTheme(th.id)}
                                  style={[styles.themeChip, editTheme === th.id && styles.themeChipSelected]}
                                >
                                  <LinearGradient colors={[th.gradientStart, th.gradientEnd]} style={styles.themeChipGrad}>
                                    <Text style={styles.themeChipText}>{t(`dp.theme_${th.id}`, { defaultValue: th.name })}</Text>
                                  </LinearGradient>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </ScrollView>
                        </View>
                        <View style={styles.modalBtns}>
                          <TouchableOpacity
                            testID="cancel-edit-btn"
                            style={dynamicStyles.cancelBtn}
                            onPress={() => {
                              setEditName(infoHouse.name);
                              setEditDescription(infoHouse.description || '');
                              setEditTheme(infoHouse.theme_index);
                              setEditMode(false);
                            }}
                          >
                            <Text style={dynamicStyles.cancelBtnText}>{t('dp.cancel')}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            testID="save-house-btn"
                            style={[styles.confirmBtn, { backgroundColor: THEMES[editTheme].accent }]}
                            onPress={handleSaveHouseEdit}
                            disabled={saving}
                          >
                            {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.confirmBtnText}>{t('dp.save')}</Text>}
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <View style={{ gap: 12 }}>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>{t('dp.name')}</Text>
                          <Text style={dynamicStyles.infoValue}>{infoHouse.name}</Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>{t('dp.desc')}</Text>
                          <Text style={dynamicStyles.infoDescription}>
                            {infoHouse.description || t('dp.no_desc')}
                          </Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>{t('dp.theme')}</Text>
                          <Text style={dynamicStyles.infoValue}>{t(`dp.theme_${THEMES[infoHouse.theme_index]?.id ?? 0}`, { defaultValue: THEMES[infoHouse.theme_index]?.name ?? '' })}</Text>
                        </View>
                        <TouchableOpacity
                          testID="edit-house-btn"
                          style={dynamicStyles.editBtn}
                          onPress={() => setEditMode(true)}
                        >
                          <Text style={dynamicStyles.editBtnText}>{t('dp.edit_house')}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                </>
              )}
            </View>
          </View>
      </Modal>
    </SafeAreaView>

      {/* Delete House Confirm Modal */}
      <ConfirmModal
        visible={showDeleteHouseModal}
        title={t('dp.delete_house', { defaultValue: 'Delete House' })}
        message={t('dp.delete_house_msg', { defaultValue: 'This house must be empty. Continue?' })}
        onDismiss={() => setShowDeleteHouseModal(false)}
        buttons={[
          { text: t('ah.delete', { defaultValue: 'Delete' }), variant: 'destructive', onPress: confirmDeleteHouse },
          { text: t('ah.cancel', { defaultValue: 'Cancel' }), variant: 'cancel', onPress: () => {} },
        ]}
      />

      {/* Info / Error Alert Modal */}
      <ConfirmModal
        visible={alertMsg !== null}
        title={alertMsg?.title ?? ''}
        message={alertMsg?.message}
        onDismiss={() => setAlertMsg(null)}
        buttons={[{ text: 'OK', variant: 'primary', onPress: () => {} }]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { 
    flexDirection: 'row', 
    alignItems: 'flex-start', 
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 56,
    gap: 8,
  },
  headerLeft: {
    flex: 2,
  },
  headerRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  masterReportBtn: { 
    marginTop: 2,
  },
  masterReportText: { 
    fontSize: 10, 
    color: '#888', 
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  houseTabs: { maxHeight: 100 },
  houseTabsContent: { paddingHorizontal: 16, paddingBottom: 12, gap: 10, alignItems: 'center' },
  houseTab: { borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent', width: 150 },
  houseTabGrad: { paddingVertical: 10, paddingHorizontal: 12 },
  houseTabHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  houseTabNum: { color: 'rgba(255,255,255,0.4)', fontSize: 10, fontWeight: '700' },
  infoIconFixed: { flexShrink: 0 },
  houseBarActions: { flexDirection: 'row', gap: 8, flexShrink: 0 },
  gemList: { padding: 16, gap: 12, paddingBottom: 100 },
  gemCard: { minHeight: 110 },
  gemCardInner: { padding: 16, gap: 6 },
  gemCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gemIndexContainer: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 50 },
  gemIndex: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  dueLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  exportAllText: { fontSize: 18 },
  gemName: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  gemBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 6 },
  gemAmount: { fontSize: 15, fontWeight: '700' },
  gemFreq: { fontSize: 12, fontWeight: '400', color: 'rgba(255,255,255,0.5)' },
  penBtn: { padding: 2 },
  sparklineRow: { marginTop: 4, marginBottom: 2, paddingLeft: 2 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  pinBtn: { padding: 4, borderRadius: 8 },
  reorderBtn: { padding: 4, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.08)' },
  triCheckbox: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  triCheckSymbol: { color: '#fff', fontSize: 14, fontWeight: '800', lineHeight: 16 },
  legacyBadge: { fontSize: 11, marginTop: 2 },
  fab: {
    position: 'absolute', right: 20, bottom: 20,
    paddingVertical: 14, paddingHorizontal: 20, borderRadius: 30,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 8,
  },
  fabText: { color: '#000', fontWeight: '800', fontSize: 14 },
  themeChip: { borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  themeChipSelected: { borderColor: '#fff' },
  themeChipGrad: { paddingVertical: 8, paddingHorizontal: 14 },
  themeChipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  themeChipCompact: { borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  themeChipGradCompact: { paddingVertical: 6, paddingHorizontal: 10 },
  themeChipTextCompact: { color: '#fff', fontSize: 10, fontWeight: '700' },
  modalBtns: { flexDirection: 'row', gap: 10 },
  confirmBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  confirmBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
  charCounter: { fontSize: 11, textAlign: 'right', marginTop: 4 },
  houseIndexBadge: { alignSelf: 'flex-start', borderRadius: 10, overflow: 'hidden', marginBottom: 8 },
  houseIndexGrad: { paddingVertical: 6, paddingHorizontal: 14 },
  houseIndexText: { color: '#fff', fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
});
