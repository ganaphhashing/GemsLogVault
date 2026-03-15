import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../hooks/useThemeColors';
import { Gem, House } from '../../services/database';
import { formatDateWith12h, formatTimestamp12h, getEffectiveEventMs } from '../../utils/periodUtils';
import { ALARM_SOUNDS } from '../../constants/FrequencyTypes';
import { roundCurrency, getCurrencySymbol } from '../../utils/currency';
import { THEMES } from '../../constants/Themes';
import { exportGemPDF } from '../../services/gemExport';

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

export default function OriginalIntent({ gem, accent, house, periodStatus = null }: Props) {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();
  const currencySymbol = getCurrencySymbol();
  const alarmSoundName = t(`gn.alarm_sound_${gem.alarm_sound_index || 1}`, { defaultValue: ALARM_SOUNDS.find(s => s.id === (gem.alarm_sound_index || 1))?.name ?? 'Default' });
  const alarmStatus = gem.is_alarm_on ? t('oi.enabled') : t('oi.off');

  // Compute the effective next event time for display
  const nextEventMs = gem.is_frequency_on ? getEffectiveEventMs(gem, periodStatus) : null;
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

  const amtDisplay = `${currencySymbol}${roundCurrency(gem.amount).toFixed(2)}`;
  const qtyDisplay = (gem.quantity ?? 1) > 0
    ? `${roundCurrency(gem.quantity ?? 1).toFixed(2)}${gem.unit_label ? ` ${gem.unit_label}` : ''}`
    : '—';
  const penaltyDisplay = (gem.penalty_amount ?? 0) > 0
    ? `${currencySymbol}${roundCurrency(gem.penalty_amount).toFixed(2)} × ${roundCurrency(gem.penalty_quantity ?? 0).toFixed(2)}${gem.unit_label ? ` ${gem.unit_label}` : ''}`
    : '—';
  const trendLineDisplay = (gem.is_trend_on ?? 1) !== 0 ? t('gn.on') : t('gn.off');

  const rowProps = { accent, textColor: colors.text.primary, borderColor: colors.border.subtle };

  // House theme info
  const houseTheme = house != null ? (THEMES[house.theme_index] ?? THEMES[0]) : null;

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
      <Row label={t('oi.trend_line')} value={trendLineDisplay} {...rowProps} />
      <Row label={t('oi.frequency')} value={freqLabel} {...rowProps} />
      <Row label={t('oi.start_date')} value={formatDateWith12h(gem.start_date, gem.start_time)} {...rowProps} />
      {nextEventLabel && (
        <Row label={t('oi.next_event', { defaultValue: 'Next Event' })} value={nextEventLabel} {...rowProps} />
      )}
      <Row label={t('oi.alarm')} value={gem.is_alarm_on ? t('oi.enabled') : t('oi.off')} {...rowProps} />
      <Row label={t('oi.gem_index')} value={`#${String(gem.gem_index).padStart(2, '0')}`} {...rowProps} />
      <Row label={t('oi.created')} value={formatTimestamp12h(gem.created_at)} {...rowProps} />
      <Row label={t('oi.last_edited')} value={gem.updated_at ? formatTimestamp12h(gem.updated_at) : '—'} {...rowProps} />
      <Row label={t('oi.edit_count')} value={String(gem.edit_count ?? 0)} {...rowProps} />
      {gem.gem_uuid ? (
        <Row label={t('oi.uuid')} value={gem.gem_uuid} {...rowProps} />
      ) : null}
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
    alignItems: 'center' 
  },
  exportBtnText: { 
    color: '#000', 
    fontWeight: '700', 
    fontSize: 14 
  },
});
