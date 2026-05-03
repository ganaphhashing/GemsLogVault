import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../hooks/useThemeColors';
import { Gem, House } from '../../services/database';
import { formatDateWith12h, formatTimestamp12h, getEffectiveEventMs } from '../../utils/periodUtils';
import { ALARM_SOUNDS } from '../../constants/FrequencyTypes';
import { roundCurrency, getCurrencySymbol } from '../../utils/currency';
import { THEMES } from '../../constants/Themes';
import { exportGemPDF } from '../../services/gemExport';
import { isDateSkipped } from '../../utils/scheduleUtils';

interface Props { gem: Gem; accent: string; house?: House | null; periodStatus?: 'completed' | 'missed' | null; }

function Row({ label, value, accent, textColor, borderColor }: {
  label: string; value: string; accent: string; textColor: string; borderColor: string;
}) {
  return (
    <View style={[styles.row, { borderBottomColor: borderColor }]}>
      <Text style={[styles.rowLabel, { color: textColor }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: accent }]} numberOfLines={2}>{value || '—'}</Text>
    </View>
  );
}

/** Compact month-at-a-glance heatmap showing scheduled vs skipped days */
function SkipVisualizer({ gem, accent }: { gem: Gem; accent: string }) {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();

  const { skipWds, skipOccs, startDate } = useMemo(() => {
    let sw: number[] = [];
    let so: Record<string, number[]> = {};
    try { sw = JSON.parse(gem.skip_weekdays || '[]'); } catch {}
    try { so = JSON.parse(gem.skip_occurrences || '{}'); } catch {}
    return { skipWds: sw, skipOccs: so, startDate: gem.start_date || '' };
  }, [gem.skip_weekdays, gem.skip_occurrences, gem.start_date]);

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay(); // 0=Sun

  // Build day cells: null = empty filler, number = day in month
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  // Pad to complete last row
  while (cells.length % 7 !== 0) cells.push(null);

  const mm = String(month + 1).padStart(2, '0');
  const todayDay = today.getDate();

  const DAYS_SHORT = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 7 + i); // 2024-01-07 is Sunday
    return new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' }).format(d);
  });

  const monthName = today.toLocaleString(i18n.language, { month: 'long', year: 'numeric' });

  return (
    <View style={[styles.vizCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
      <Text style={[styles.vizTitle, { color: colors.text.secondary }]}>
        {t('oi.visualizer_title')}
      </Text>
      <Text style={[styles.vizMonth, { color: colors.text.primary }]}>{monthName}</Text>

      {/* Day-of-week headers */}
      <View style={styles.calRow}>
        {DAYS_SHORT.map((d, i) => (
          <View key={i} style={styles.calHeaderCell}>
            <Text style={[styles.calHeaderText, { color: colors.text.tertiary }]}>{d}</Text>
          </View>
        ))}
      </View>

      {/* Day cells */}
      {Array.from({ length: cells.length / 7 }).map((_, rowIdx) => (
        <View key={rowIdx} style={styles.calRow}>
          {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((dayNum, colIdx) => {
            if (dayNum === null) {
              return <View key={colIdx} style={styles.calCell} />;
            }

            const dateStr = `${year}-${mm}-${String(dayNum).padStart(2, '0')}`;
            const isBeforeStart = startDate && dateStr < startDate;
            const isToday = dayNum === todayDay;

            // For week frequency, only the anchor weekday gets any treatment
            const anchorWd = startDate ? new Date(startDate + 'T00:00:00').getDay() : -1;
            const cellWd = (colIdx + firstDow) % 7; // day of week for this cell
            // Actually, compute weekday from the date directly:
            const cellWeekday = new Date(dateStr).getDay();

            const isWeeklyOff = gem.frequency_type === 'week' && cellWeekday !== anchorWd;

            const skipped = !isBeforeStart && !isWeeklyOff && isDateSkipped(dateStr, {
              frequency_type: gem.frequency_type,
              skip_weekdays: gem.skip_weekdays || '[]',
              skip_occurrences: gem.skip_occurrences || '{}',
            });

            const scheduled = !isBeforeStart && !isWeeklyOff && !skipped;

            let cellBg = 'transparent';
            let cellBorder = colors.border.subtle;
            let textColor = colors.text.tertiary;
            let displayText = String(dayNum);

            if (isBeforeStart || isWeeklyOff) {
              // Ghost — no visual
              cellBg = 'transparent';
              textColor = colors.text.tertiary + '40';
              cellBorder = 'transparent';
            } else if (skipped) {
              cellBg = '#EF444412';
              cellBorder = '#EF444430';
              textColor = '#EF4444';
            } else if (scheduled) {
              cellBg = accent + '20';
              cellBorder = accent + '60';
              textColor = accent;
            }

            return (
              <View
                key={colIdx}
                style={[
                  styles.calCell,
                  { backgroundColor: cellBg, borderColor: cellBorder },
                  isToday && { borderColor: accent, borderWidth: 1.5 },
                ]}
              >
                {skipped ? (
                  <Text style={{ color: textColor, fontSize: 7, fontWeight: '700' }}>—</Text>
                ) : (
                  <Text style={[styles.calDayText, { color: textColor, fontWeight: scheduled ? '700' : '400' }]}>
                    {dayNum}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      ))}

      {/* Legend */}
      <View style={styles.vizLegend}>
        <View style={[styles.vizLegendDot, { backgroundColor: accent + '20', borderColor: accent + '60' }]} />
        <Text style={[styles.vizLegendText, { color: colors.text.tertiary }]}>{t('oi.scheduled_day')}</Text>
        <View style={[styles.vizLegendDot, { backgroundColor: '#EF444412', borderColor: '#EF444430', marginLeft: 10 }]} />
        <Text style={[styles.vizLegendText, { color: colors.text.tertiary }]}>{t('oi.skipped_day')}</Text>
      </View>
    </View>
  );
}

/** Active Days & Exceptions summary chips row */
function SkipScheduleRow({ gem, accent, borderColor }: { gem: Gem; accent: string; borderColor: string }) {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();

  const skipWds = useMemo(() => {
    try { return JSON.parse(gem.skip_weekdays || '[]') as number[]; } catch { return []; }
  }, [gem.skip_weekdays]);

  const skipOccs = useMemo(() => {
    try { return JSON.parse(gem.skip_occurrences || '{}') as Record<string, number[]>; } catch { return {}; }
  }, [gem.skip_occurrences]);

  const hasRules = skipWds.length > 0 || Object.values(skipOccs).some(a => a.length > 0);
  const anchorWd = gem.start_date ? new Date(gem.start_date + 'T00:00:00').getDay() : -1;
  const DAYS_SHORT = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 7 + i); // 2024-01-07 is Sunday
    return new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' }).format(d);
  });

  const occLabels: Record<number, string> = {
    1: t('gn.occ_1'), 2: t('gn.occ_2'), 3: t('gn.occ_3'), 4: t('gn.occ_4'), 5: t('gn.occ_5'),
  };

  return (
    <View style={[styles.skipRulesContainer, { borderColor: colors.border.subtle }]}>
      <Text style={[styles.skipRulesLabel, { color: colors.text.tertiary }]}>
        {t('oi.schedule_rules')}
      </Text>

      {!hasRules ? (
        <Text style={[styles.allActiveText, { color: colors.text.secondary }]}>
          {t('oi.all_active')}
        </Text>
      ) : (
        <>
          {/* Weekday chips — DAILY only */}
          {gem.frequency_type === 'day' && (
            <View style={styles.skipChipRow}>
              {[0, 1, 2, 3, 4, 5, 6].map(wd => {
                const isActive = !skipWds.includes(wd);
                const isStart = wd === anchorWd;
                return (
                  <View
                    key={wd}
                    style={[
                      styles.skipDayChip,
                      {
                        backgroundColor: isStart ? accent : isActive ? accent + '22' : colors.bg.card,
                        borderColor: isStart ? accent : isActive ? accent + '60' : colors.border.base,
                        opacity: isActive ? 1 : 0.5,
                      },
                    ]}
                  >
                    <Text style={[styles.skipDayChipText, { color: isStart ? '#fff' : isActive ? accent : colors.text.tertiary }]}>
                      {DAYS_SHORT[wd]}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Occurrence chips */}
          {(() => {
            const activeWds = gem.frequency_type === 'day'
              ? [0, 1, 2, 3, 4, 5, 6].filter(d => !skipWds.includes(d))
              : [anchorWd];

            const rowsWithOccs = activeWds.filter(wd => (skipOccs[String(wd)] || []).length > 0);
            if (rowsWithOccs.length === 0) return null;

            return rowsWithOccs.map(wd => (
              <View key={wd} style={styles.occRuleRow}>
                <Text style={[styles.occRuleDayLabel, { color: colors.text.secondary }]}>
                  {DAYS_SHORT[wd]}:
                </Text>
                {(skipOccs[String(wd)] || []).map(occ => (
                  <View key={occ} style={[styles.occRuleChip, { borderColor: '#EF444450', backgroundColor: '#EF444412' }]}>
                    <Text style={[styles.occRuleChipText, { color: '#EF4444' }]}>
                      {occLabels[occ] ?? `#${occ}`}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.occRuleSuffix, { color: colors.text.tertiary }]}>skipped</Text>
              </View>
            ));
          })()}
        </>
      )}
    </View>
  );
}

export default function OriginalIntent({ gem, accent, house, periodStatus = null }: Props) {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();
  const currencySymbol = getCurrencySymbol();
  const alarmSoundName = t(`gn.alarm_sound_${gem.alarm_sound_index || 1}`, { defaultValue: ALARM_SOUNDS.find(s => s.id === (gem.alarm_sound_index || 1))?.name ?? 'Default' });
  const alarmStatus = gem.is_alarm_on ? t('oi.enabled') : t('oi.off');

  const nextEventMs = gem.status === 'active' && gem.is_frequency_on ? getEffectiveEventMs(gem, periodStatus) : null;
  const nextEventLabel = nextEventMs
    ? (() => {
        const d = new Date(nextEventMs);
        const locale = { en: 'en-IN', hi: 'hi-IN', zh: 'zh-CN', es: 'es-ES', ar: 'ar-SA', fr: 'fr-FR', bn: 'bn-IN', pt: 'pt-BR', ru: 'ru-RU', de: 'de-DE', ja: 'ja-JP', ko: 'ko-KR', te: 'te-IN', ta: 'ta-IN', mr: 'mr-IN' }[i18n.language] || 'en-IN';
        const datePart = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
        const timePart = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
        return `${datePart}, ${timePart}`;
      })()
    : null;

  const FREQ_T_MAP: Record<string, string> = {
    daily: t('gn.freq_day'), weekly: t('gn.freq_week'), monthly: t('gn.freq_month'),
    day: t('gn.freq_day'), week: t('gn.freq_week'), fortnight: t('gn.freq_fortnight'),
    month: t('gn.freq_month'), quarter: t('gn.freq_quarter'),
    'half-year': t('gn.freq_halfyear'), year: t('gn.freq_year'), 'two-years': t('gn.freq_twoyears'),
  };

  const freqLabel = gem.is_frequency_on
    ? (FREQ_T_MAP[gem.frequency_type || gem.frequency] ?? gem.frequency)
    : t('oi.one_time_event');

  // Display the TOTAL planned amount (unit amount × quantity) — per user spec
  // the gem card and intent must reflect what the user will actually log,
  // not the raw unit price.
  const _qty = (gem.quantity ?? 1);
  const totalAmount = roundCurrency(gem.amount * (_qty || 1));
  const amtDisplay = `${currencySymbol}${totalAmount.toFixed(2)}`;
  const qtyDisplay = (gem.quantity ?? 1) > 0
    ? `${roundCurrency(gem.quantity ?? 1).toFixed(2)}${gem.unit_label ? ` ${gem.unit_label}` : ''}`
    : '—';
  const penaltyAmt = roundCurrency(gem.penalty_amount ?? 0);
  const penaltyQty = roundCurrency(gem.penalty_quantity ?? 1);
  const penaltyDisplay = `${currencySymbol}${penaltyAmt.toFixed(2)} × ${penaltyQty.toFixed(2)}${gem.unit_label ? ` ${gem.unit_label}` : ''}`;
  const rowProps = { accent, textColor: colors.text.primary, borderColor: colors.border.subtle };

  const houseTheme = house != null ? (THEMES[house.theme_index] ?? THEMES[0]) : null;
  const isSkipEligible = gem.is_frequency_on && (gem.frequency_type === 'day' || gem.frequency_type === 'week');

  const handleExportGem = async () => {
    const result = await exportGemPDF(gem.id);
    if (!result.success) {
      Alert.alert('Export Failed', result.message);
    }
  };

  return (
    <View style={styles.container} testID="original-intent">
      {/* House Info Banner */}
      {house && houseTheme && (
        <View style={[styles.houseBanner, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <View style={styles.houseBannerLeft}>
            <View style={[styles.houseThemeDot, { backgroundColor: houseTheme.accent }]} />
            <Text style={[styles.houseThemeName, { color: houseTheme.accent }]}>{t(`dp.theme_${house.theme_index}`, { defaultValue: houseTheme.name })}</Text>
          </View>
          <View style={styles.houseBannerRight}>
            <Text style={[styles.houseName, { color: colors.text.primary }]}>{house.name}</Text>
            <Text style={[styles.houseIndex, { color: colors.text.tertiary }]}>{t('gn.house_badge', { n: String(house.id).padStart(2, '0') })}</Text>
          </View>
        </View>
      )}

      <Row label={t('oi.gem_name')} value={gem.name} {...rowProps} />
      {(gem.is_financial ?? 1) !== 0 ? (
        <>
          <Row label={t('oi.planned_amt')} value={amtDisplay} {...rowProps} />
          <Row label={t('oi.quantity')} value={qtyDisplay} {...rowProps} />
          <Row label={t('oi.missed_penalty')} value={penaltyDisplay} {...rowProps} />
        </>
      ) : (
        <>
          {(gem.ch1_enabled ?? 0) !== 0 && (
            <Row label={t('oi.channel_1')} value={`${gem.ch1_label || '—'}${gem.ch1_target ? `  ·  ${t('oi.target_label')} ${gem.ch1_target}` : ''}`} {...rowProps} />
          )}
          {(gem.ch2_enabled ?? 0) !== 0 && gem.ch2_label && (
            <Row label={t('oi.channel_2')} value={`${gem.ch2_label}${gem.ch2_target ? `  ·  ${t('oi.target_label')} ${gem.ch2_target}` : ''}`} {...rowProps} />
          )}
        </>
      )}
      <Row label={t('oi.frequency')} value={freqLabel} {...rowProps} />
      <Row label={t('oi.start_date')} value={formatDateWith12h(gem.start_date, gem.start_time)} {...rowProps} />
      {/* Step gems are continuous — no periodic "Next Event" and no further alarms once started.
          Hide both rows entirely so the Intent tab accurately reflects the gem's actual behaviour. */}
      {gem.is_step_tracker !== 1 && (
        <>
          {nextEventLabel ? (
            <Row label={t('oi.next_event', { defaultValue: 'Next Event' })} value={nextEventLabel} {...rowProps} />
          ) : (
            <Row label={t('oi.next_event', { defaultValue: 'Next Event' })} value={t('oi.none', { defaultValue: 'None' })} {...rowProps} />
          )}
          <Row label={t('oi.alarm')} value={gem.status !== 'active' ? t('oi.none') : (gem.is_alarm_on ? t('oi.enabled') : t('oi.off'))} {...rowProps} />
        </>
      )}
      {gem.is_step_tracker === 1 && (
        <Row
          label={t('oi.tracking_mode', { defaultValue: 'Tracking' })}
          value={t('oi.continuous', { defaultValue: 'Continuous (step sensor)' })}
          {...rowProps}
        />
      )}
      <Row label={t('oi.gem_index')} value={`#${String(gem.gem_index).padStart(2, '0')}`} {...rowProps} />
      <Row label={t('oi.created')} value={formatTimestamp12h(gem.created_at)} {...rowProps} />
      <Row label={t('oi.last_edited')} value={gem.updated_at ? formatTimestamp12h(gem.updated_at) : '—'} {...rowProps} />
      <Row label={t('oi.edit_count')} value={String(gem.edit_count ?? 0)} {...rowProps} />
      {gem.gem_uuid ? (
        <Row label={t('oi.uuid')} value={gem.gem_uuid} {...rowProps} />
      ) : null}

      {/* ── Phase 26: Active Days & Exceptions + Smart Skip Visualizer ───── */}
      {isSkipEligible && (
        <>
          <SkipScheduleRow
            gem={gem}
            accent={accent}
            borderColor={colors.border.subtle}
          />
          <SkipVisualizer gem={gem} accent={accent} />
        </>
      )}

      {gem.description ? (
        <View style={[styles.notesBox, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.notesLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('oi.description')}</Text>
          <Text style={[styles.notesText, { color: colors.text.primary, fontWeight: '700' }]}>{gem.description}</Text>
        </View>
      ) : null}
      {gem.notes ? (
        <View style={[styles.notesBox, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.notesLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('oi.notes')}</Text>
          <Text style={[styles.notesText, { color: colors.text.primary, fontWeight: '700' }]}>{gem.notes}</Text>
        </View>
      ) : null}

      {/* Export Gem Button */}
      <TouchableOpacity
        testID="export-gem-pdf-btn"
        style={[styles.exportBtn, { backgroundColor: accent }]}
        onPress={handleExportGem}
      >
        <Text style={styles.exportBtnText}>{t('oi.export_gem')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 2 },
  houseBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  houseBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  houseThemeDot: { width: 12, height: 12, borderRadius: 6 },
  houseThemeName: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  houseBannerRight: { alignItems: 'flex-end', gap: 2 },
  houseName: { fontSize: 13, fontWeight: '700' },
  houseIndex: { fontSize: 11, fontWeight: '500' },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1,
  },
  rowLabel: { fontSize: 13, fontWeight: '500', flex: 1 },
  rowValue: { fontSize: 13, fontWeight: '700', textAlign: 'right', flex: 1.4 },
  notesBox: {
    borderRadius: 10, padding: 12, marginTop: 8, borderWidth: 1,
  },
  notesLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 },
  notesText: { fontSize: 14, fontWeight: '600', lineHeight: 21 },
  exportBtn: {
    marginTop: 16,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  exportBtnText: {
    color: '#000',
    fontWeight: '700',
    fontSize: 14,
  },
  // ── Skip Schedule Row ──────────────────────────────────────────────────────
  skipRulesContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  skipRulesLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  allActiveText: {
    fontSize: 13,
    fontWeight: '500',
    fontStyle: 'italic',
  },
  skipChipRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  skipDayChip: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipDayChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  occRuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  occRuleDayLabel: {
    fontSize: 12,
    fontWeight: '700',
    minWidth: 18,
  },
  occRuleChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  occRuleChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  occRuleSuffix: {
    fontSize: 11,
    fontStyle: 'italic',
  },
  // ── Smart Skip Visualizer ─────────────────────────────────────────────────
  vizCard: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  vizTitle: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  vizMonth: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  calRow: {
    flexDirection: 'row',
    gap: 2,
  },
  calHeaderCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 3,
  },
  calHeaderText: {
    fontSize: 9,
    fontWeight: '600',
  },
  calCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: 'transparent',
    minHeight: 24,
  },
  calDayText: {
    fontSize: 9,
    fontWeight: '500',
  },
  vizLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  vizLegendDot: {
    width: 12,
    height: 12,
    borderRadius: 3,
    borderWidth: 1,
  },
  vizLegendText: {
    fontSize: 10,
    fontWeight: '500',
  },
});
