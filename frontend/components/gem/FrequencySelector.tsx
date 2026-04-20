import React from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Alert,
  StyleSheet, I18nManager,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FrequencyType } from '../../constants/FrequencyTypes';
import { FREQ_OPTIONS } from '../../constants/FrequencyTypes';
import { getStartWeekday } from '../../utils/scheduleUtils';

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface FrequencySelectorProps {
  isFrequencyOn: boolean;
  onToggleFrequency: () => void;
  frequencyType: FrequencyType;
  onSelectFrequency: (type: FrequencyType) => void;
  customInterval: string;
  onCustomIntervalChange: (val: string) => void;
  skipWeekdays: number[];
  setSkipWeekdays: React.Dispatch<React.SetStateAction<number[]>>;
  skipOccurrences: Record<string, number[]>;
  setSkipOccurrences: React.Dispatch<React.SetStateAction<Record<string, number[]>>>;
  startDate: string;
  isStepTracker: boolean;
  colors: any;
}

export default function FrequencySelector({
  isFrequencyOn,
  onToggleFrequency,
  frequencyType,
  onSelectFrequency,
  customInterval,
  onCustomIntervalChange,
  skipWeekdays,
  setSkipWeekdays,
  skipOccurrences,
  setSkipOccurrences,
  startDate,
  isStepTracker,
  colors,
}: FrequencySelectorProps) {
  const { t } = useTranslation();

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

  return (
    <>
      {/* Frequency type selector */}
      <View style={styles.fieldGroup}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: colors.text.secondary }]}>
            {t('gn.frequency')}{isStepTracker ? '  (Locked: Daily)' : ''}
          </Text>
          <TouchableOpacity
            testID="freq-toggle-btn"
            style={[styles.toggle, { backgroundColor: isFrequencyOn ? colors.accent : colors.border.base, opacity: isStepTracker ? 0.5 : 1 }]}
            onPress={onToggleFrequency}
            disabled={isStepTracker}
          >
            <View style={[styles.toggleThumb, { transform: [{ translateX: I18nManager.isRTL ? (isFrequencyOn ? 2 : 18) : (isFrequencyOn ? 18 : 2) }] }]} />
          </TouchableOpacity>
        </View>

        {isFrequencyOn && (
          <>
            <View style={styles.freqGrid}>
              {FREQ_OPTIONS.filter(f => f.key !== 'custom').map(opt => {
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
                    onPress={() => { if (!isStepTracker) onSelectFrequency(opt.key as FrequencyType); }}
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
                onPress={() => { if (!isStepTracker) onSelectFrequency('custom'); }}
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
                  onChangeText={v => {
                    const n = parseInt(v.replace(/[^0-9]/g, '')) || 1;
                    onCustomIntervalChange(String(Math.max(1, Math.min(365, n))));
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

      {/* Active Days & Exceptions (Day / Week only) */}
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
                            setSkipWeekdays(prev => [...prev, wd]);
                            setSkipOccurrences(prev => {
                              const n = { ...prev };
                              delete n[String(wd)];
                              return n;
                            });
                          } else {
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
    </>
  );
}

const styles = StyleSheet.create({
  fieldGroup: { marginBottom: 18 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '700' },
  toggle: { width: 44, height: 24, borderRadius: 12, justifyContent: 'center', paddingHorizontal: 2 },
  toggleThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },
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
  subLabel: { fontSize: 12, fontWeight: '400' },
  skipWeekdayRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  skipWdChip: {
    minWidth: 40, paddingHorizontal: 8, paddingVertical: 6,
    borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  skipWdChipText: { fontSize: 11, fontWeight: '700' },
  occRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' },
  occDayLabel: { fontSize: 11, fontWeight: '600', minWidth: 28 },
  occChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  occChipText: { fontSize: 11, fontWeight: '700' },
});
