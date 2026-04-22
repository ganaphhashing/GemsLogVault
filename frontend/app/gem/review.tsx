import React, { useState, useRef } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, Platform, Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { createActiveGem, editGem, getGem, migrateGemHouse, cloneGemLogs } from '../../services/database';
import { useApp } from '../../store/AppContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { FrequencyType } from '../../constants/FrequencyTypes';
import { scheduleGemNotification, cancelGemNotification } from '../../services/alarmService';
import { getCurrencySymbol, roundCurrency } from '../../utils/currency';
import { buildScheduleSummary, getUpcomingScheduledDates } from '../../utils/scheduleUtils';

function formatDate(dateStr: string, lang: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  return new Intl.DateTimeFormat(lang, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(d);
}

function formatAmount(amt: number): string {
  const symbol = getCurrencySymbol();
  return `${symbol}${roundCurrency(amt).toFixed(2)}`;
}

export default function ReviewScreen() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { pendingGemData, setPendingGemData, refreshWallet, refreshGems, wallet, houses } = useApp();
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);
  // Data Integrity Popup — shown for edit/clone before save
  const [showIntegrityWarning, setShowIntegrityWarning] = useState(false);
  // useRef so handleConfirm always reads the latest acknowledged value (avoids stale closure)
  const integrityAcknowledgedRef = useRef(false);

  if (!pendingGemData) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg.primary, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: colors.text.tertiary }}>{t('gr.no_data')}</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: colors.accent }}>{t('gr.go_back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const {
    houseId, gemIndex, isEdit, gemId, name, description, amount,
    startDate, startTime, isFrequencyOn, frequencyType, frequencyDetails,
    customIntervalDays, isAlarmOn, alarmSoundIndex, notes,
    quantity = 1, unitLabel = '', penaltyAmount = 0, penaltyQuantity = 0,
    isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
    ch2Enabled = 0, ch2Label = '', ch2Target = 0,
    skipWeekdays = '[]', skipOccurrences = '{}',
    isStepTracker = 0, stepStartTimestamp = '',
  } = pendingGemData;
  const isCloneFlow = !!(pendingGemData.cloneWithLogs !== undefined && pendingGemData.sourceGemId);

  // Resolve the destination house (may differ if user changed it in new.tsx)
  const targetHouseId = pendingGemData.targetHouseId ?? houseId;
  const destHouse = houses.find(h => h.id === targetHouseId);

  const FREQ_DESC_MAP: Record<string, string> = {
    day: t('gn.freq_day_desc'), week: t('gn.freq_week_desc'),
    fortnight: t('gn.freq_fortnight_desc'), month: t('gn.freq_month_desc'),
    quarter: t('gn.freq_quarter_desc'), 'half-year': t('gn.freq_halfyear_desc'),
    year: t('gn.freq_year_desc'), 'two-years': t('gn.freq_twoyears_desc'),
    custom: t('gn.custom_desc').replace('N', String(customIntervalDays)),
  };
  const freqLabel = isFrequencyOn ? (FREQ_DESC_MAP[frequencyType] ?? frequencyType) : t('gr.freq_off');
  const alarmLabel = isAlarmOn ? t('gn.on') : t('gr.alarm_off');

  const handleConfirm = async () => {
    if (busy) return;
    // Data Integrity check for edit or clone flows
    if ((isEdit || isCloneFlow) && !integrityAcknowledgedRef.current) {
      setShowIntegrityWarning(true);
      return;
    }
    setBusy(true);
    try {
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      let newGemId: number | null = null;

      if (isEdit && gemId) {
        const result = await editGem(
          gemId, name, description, amount, startDate, startTime,
          isFrequencyOn ? 1 : 0, frequencyType, frequencyDetails,
          customIntervalDays, isAlarmOn ? 1 : 0, alarmSoundIndex, notes,
          quantity, unitLabel, penaltyAmount, penaltyQuantity, 0,
          isFinancial, ch1Enabled, ch1Label, ch1Target, ch2Enabled, ch2Label, ch2Target,
          skipWeekdays, skipOccurrences,
          isStepTracker ?? 0, stepStartTimestamp ?? ''
        );
        if (!result.success) {
          if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          alert(result.error || 'Failed to save gem.');
          setBusy(false);
          return;
        }
        newGemId = gemId;

        // House migration: if user changed the destination house, migrate now
        const targetHouseId = pendingGemData?.targetHouseId ?? houseId;
        if (targetHouseId !== houseId) {
          const migResult = await migrateGemHouse(gemId, targetHouseId);
          if (!migResult.success) {
            alert(migResult.error || 'Migration failed.');
            setBusy(false);
            return;
          }
          await refreshGems(targetHouseId);
        }
      } else {
        const result = await createActiveGem(
          houseId, gemIndex, name, description, amount, startDate, startTime,
          isFrequencyOn ? 1 : 0, frequencyType, frequencyDetails,
          customIntervalDays, isAlarmOn ? 1 : 0, alarmSoundIndex, notes,
          quantity, unitLabel, penaltyAmount, penaltyQuantity, 0,
          isFinancial, ch1Enabled, ch1Label, ch1Target, ch2Enabled, ch2Label, ch2Target,
          skipWeekdays, skipOccurrences,
          isStepTracker ?? 0, stepStartTimestamp ?? ''
        );
        if (!result.gem) {
          if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          alert(result.error || 'Failed to create gem.');
          setBusy(false);
          return;
        }
        newGemId = result.gem.id;
        // Phase 27 — Clone with Logs: copy all source logs into new gem
        if (pendingGemData.cloneWithLogs && pendingGemData.sourceGemId) {
          await cloneGemLogs(
            pendingGemData.sourceGemId,
            result.gem.id,
            pendingGemData.sourceGemName || name,
            result.gem.legacy_balance ?? 0
          );
        }
      }

      // Schedule or cancel notification using the full gem object (which has gem_uuid)
      const freshGem = await getGem(newGemId);
      if (freshGem) {
        if (isAlarmOn) {
          await scheduleGemNotification(freshGem);
        } else {
          await cancelGemNotification(freshGem.gem_uuid);
        }
      }

      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refreshWallet();
      await refreshGems(houseId);
      setPendingGemData(null);

      if (isEdit) {
        router.back();
        router.back();
      } else {
        router.dismissAll();
      }
    } catch (e: any) {
      alert(e?.message || 'An error occurred.');
      setBusy(false);
    }
  };

  return (
    <>
    <View style={[styles.container, { backgroundColor: colors.bg.primary }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border.base }]}>
        <TouchableOpacity onPress={() => router.back()} testID="review-back-btn" style={styles.backBtn}>
          <Text style={[styles.backText, { color: colors.accent }]}>{t('gr.back_edit')}</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text.primary }]}>{t('gr.title')}</Text>
        <View style={{ width: 100 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Gem ID Badge */}
        <View style={styles.badgeRow}>
          <View style={[styles.gemBadge, { backgroundColor: colors.accent + '20', borderColor: colors.accent + '50' }]}>
            <Text style={[styles.gemBadgeText, { color: colors.accent }]}>
              {t('gn.gem_badge', { n: String(gemIndex).padStart(2, '0') })}
            </Text>
          </View>
          {destHouse && (
            <View style={[styles.gemBadge, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
              <Text style={[styles.gemBadgeText, { color: colors.text.secondary }]}>
                {t('gn.house_badge', { n: String(destHouse.id).padStart(2, '0') })} · {destHouse.name}
              </Text>
            </View>
          )}
          <View style={[styles.actionBadge, { backgroundColor: isEdit ? '#2196F320' : '#4CAF5020', borderColor: isEdit ? '#2196F350' : '#4CAF5050' }]}>
            <Text style={[styles.actionBadgeText, { color: isEdit ? '#2196F3' : '#4CAF50' }]}>
              {isEdit ? t('gr.editing_badge') : t('gr.new_badge')}
            </Text>
          </View>
        </View>

        {/* Gem Name */}
        <Text style={[styles.gemName, { color: colors.text.primary }]}>{name}</Text>
        {description ? (
          <Text style={[styles.gemDesc, { color: colors.text.secondary }]}>{description}</Text>
        ) : null}

        {/* Step Tracker notice */}
        {!!isStepTracker && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#10B98115', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#10B98140' }}>
            <MaterialCommunityIcons name="shoe-print" size={19} color="#10B981" />
            <Text style={{ flex: 1, fontSize: 12, color: '#10B981', fontWeight: '600' }}>
              Step Count Tracker — Automated daily logging via pedometer. All manual logging disabled.
            </Text>
          </View>
        )}

        {/* Details Grid */}
        <View style={[styles.detailCard, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
          {isFinancial ? (
            <>
              <ReviewRow label={t('gr.amount')} value={formatAmount(amount)} colors={colors} />
              {quantity > 0 && <ReviewRow label={t('gr.quantity')} value={`${quantity.toFixed(2)}${unitLabel ? ` ${unitLabel}` : ''}`} colors={colors} />}
              {(penaltyAmount > 0 || penaltyQuantity > 0) && (
                <ReviewRow label={t('gr.missed_penalty')} value={`${formatAmount(penaltyAmount)} × ${penaltyQuantity.toFixed(2)}${unitLabel ? ` ${unitLabel}` : ''}`} colors={colors} />
              )}
            </>
          ) : (
            <>
              <ReviewRow label="Mode" value="No Cost / Measurement" colors={colors} />
              {ch1Enabled ? <ReviewRow label={`Ch1: ${ch1Label || t('oi.channel_1')}`} value={ch1Target ? `${t('gr.target_label')}: ${ch1Target}` : t('gr.no_target')} colors={colors} /> : null}
              {ch2Enabled ? <ReviewRow label={`Ch2: ${ch2Label || t('oi.channel_2')}`} value={ch2Target ? `${t('gr.target_label')}: ${ch2Target}` : t('gr.no_target')} colors={colors} /> : null}
            </>
          )}
          <ReviewRow label={t('gr.start_date')} value={formatDate(startDate, i18n.language)} colors={colors} />
          <ReviewRow label={t('gr.start_time')} value={startTime} colors={colors} />
          <ReviewRow label={t('gr.frequency')} value={freqLabel} colors={colors} highlight={isFrequencyOn} />
          <ReviewRow label={t('gr.alarm')} value={alarmLabel} colors={colors} highlight={isAlarmOn} last />
        </View>

        {/* Notes */}
        {notes ? (
          <View style={[styles.notesCard, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
            <Text style={[styles.notesLabel, { color: colors.text.tertiary }]}>{t('gr.notes')}</Text>
            <Text style={[styles.notesText, { color: colors.text.secondary }]}>{notes}</Text>
          </View>
        ) : null}

        {/* Schedule Preview — shows for day/week frequency with skip logic */}
        {isFrequencyOn && (frequencyType === 'day' || frequencyType === 'week') && (() => {
          let swArr: number[] = [];
          let soMap: Record<string, number[]> = {};
          try { swArr = JSON.parse(skipWeekdays); } catch {}
          try { soMap = JSON.parse(skipOccurrences); } catch {}
          const summary = buildScheduleSummary(frequencyType, swArr, soMap);
          const upcoming = getUpcomingScheduledDates(frequencyType, startDate, swArr, soMap, 62);
          return (
            <View style={[styles.notesCard, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
              <Text style={[styles.notesLabel, { color: colors.text.tertiary }]}>{t('gr.schedule_preview')}</Text>
              <Text style={[styles.notesText, { color: colors.text.secondary, marginBottom: 8 }]}>
                {summary || t('gr.no_skip')}
              </Text>
              {upcoming.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                  {upcoming.slice(0, 14).map(d => (
                    <View key={d} style={{
                      paddingHorizontal: 8, paddingVertical: 4,
                      borderRadius: 6, borderWidth: 1,
                      borderColor: colors.accent + '60', backgroundColor: colors.accent + '15',
                    }}>
                      <Text style={{ fontSize: 11, fontWeight: '600', color: colors.accent }}>{d}</Text>
                    </View>
                  ))}
                  {upcoming.length > 14 && (
                    <Text style={{ fontSize: 11, color: colors.text.tertiary, alignSelf: 'center' }}>
                      +{upcoming.length - 14} more
                    </Text>
                  )}
                </View>
              )}
            </View>
          );
        })()}

        {/* Cost warning */}
        <View style={[styles.costBox, { backgroundColor: colors.accent + '15', borderColor: colors.accent + '40' }]}>
          <Text style={[styles.costBoxText, { color: colors.text.secondary }]}>
            {t('gr.bar_cost_text')} <Text style={{ color: colors.accent, fontWeight: '800' }}>1 {t('gr.bar_label')}</Text> {t('gr.balance_text')} <Text style={{ color: colors.accent, fontWeight: '700' }}>{wallet.balance} {t('gr.bars_label')}</Text>
          </Text>
        </View>

        {/* Action Buttons */}
        <TouchableOpacity
          testID="confirm-create-gem-btn"
          style={[styles.confirmBtn, { backgroundColor: colors.accent, opacity: busy ? 0.7 : 1 }]}
          onPress={handleConfirm}
          disabled={busy}
        >
          <Text style={styles.confirmBtnText}>
            {busy ? t('gr.processing') : isEdit ? t('gr.confirm_save') : t('gr.confirm_create')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="review-back-edit-btn"
          style={[styles.backEditBtn, { borderColor: colors.border.base }]}
          onPress={() => router.back()}
          disabled={busy}
        >
          <Text style={[styles.backEditBtnText, { color: colors.text.secondary }]}>{t('gr.back_edit')}</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>

    {/* Data Integrity Warning Modal — edit/clone flows */}
    <Modal visible={showIntegrityWarning} transparent animationType="fade" onRequestClose={() => setShowIntegrityWarning(false)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 28 }}>
        <View style={{ backgroundColor: colors.bg.card, borderRadius: 20, padding: 24, borderWidth: 1, borderColor: '#F59E0B50', maxWidth: 380, width: '100%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Text style={{ fontSize: 22 }}>⚠️</Text>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#F59E0B', flex: 1 }}>Data Integrity Warning</Text>
          </View>
          <Text style={{ fontSize: 14, color: colors.text.secondary, lineHeight: 22, marginBottom: 20 }}>
            For accurate analytics and reports, keep Gem type and tracking metrics consistent.{'\n\n'}Changing between Currency and Step Tracker types, or altering channel labels after logging, may corrupt historical Net Balance calculations.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              testID="integrity-cancel-btn"
              style={{ flex: 1, paddingVertical: 13, borderRadius: 12, borderWidth: 1, borderColor: colors.border.base, alignItems: 'center' }}
              onPress={() => setShowIntegrityWarning(false)}
            >
              <Text style={{ color: colors.text.secondary, fontWeight: '600', fontSize: 14 }}>Go Back</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="integrity-confirm-btn"
              style={{ flex: 1, paddingVertical: 13, borderRadius: 12, backgroundColor: '#F59E0B', alignItems: 'center' }}
              onPress={() => {
                integrityAcknowledgedRef.current = true;
                setShowIntegrityWarning(false);
                // Proceed with save — ref is updated synchronously so handleConfirm sees true
                handleConfirm();
              }}
            >
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>I Understand, Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    </>
  );
}

function ReviewRow({ label, value, colors, highlight = false, last = false }: {
  label: string; value: string; colors: any; highlight?: boolean; last?: boolean;
}) {
  return (
    <View style={[styles.reviewRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border.base }]}>
      <Text style={[styles.reviewLabel, { color: colors.text.tertiary }]}>{label}</Text>
      <Text style={[styles.reviewValue, { color: highlight ? colors.accent : colors.text.primary }]}>{value}</Text>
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
  backBtn: {},
  backText: { fontSize: 14, fontWeight: '600' },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  scroll: { flex: 1 },
  content: { padding: 20, gap: 12 },
  badgeRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  gemBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  gemBadgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  actionBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  actionBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  gemName: { fontSize: 22, fontWeight: '800', letterSpacing: 0.3, marginTop: 4 },
  gemDesc: { fontSize: 14, lineHeight: 20, marginBottom: 4 },
  detailCard: {
    borderRadius: 14, borderWidth: 1, overflow: 'hidden',
  },
  reviewRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 13,
  },
  reviewLabel: { fontSize: 13, fontWeight: '500' },
  reviewValue: { fontSize: 14, fontWeight: '700', maxWidth: '60%', textAlign: 'right' },
  notesCard: { borderRadius: 14, borderWidth: 1, padding: 14 },
  notesLabel: { fontSize: 11, fontWeight: '600', marginBottom: 4, letterSpacing: 0.5 },
  notesText: { fontSize: 14, lineHeight: 20 },
  costBox: { borderRadius: 10, borderWidth: 1, padding: 12 },
  costBoxText: { fontSize: 13, lineHeight: 18 },
  confirmBtn: { borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  confirmBtnText: { color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
  backEditBtn: {
    borderRadius: 14, paddingVertical: 13, alignItems: 'center', borderWidth: 1,
  },
  backEditBtnText: { fontSize: 15, fontWeight: '600' },
});
