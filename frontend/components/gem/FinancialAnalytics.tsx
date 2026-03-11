import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Share, TextInput, Modal, useWindowDimensions, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { format, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getLogsForRange, getLogsForGem, GemLog } from '../../services/database';
import { exportAnalyticsPDF } from '../../services/gemExport';
import SparklineChart from '../charts/SparklineChart';
import TrendLineChart from '../charts/TrendLineChart';

interface Props {
  gemId: number;
  gemName: string;
  gemAmount: number;
  gemFrequency: string;
  legacyBalance: number;
  accent: string;
}

type RangeType = 'weekly' | 'monthly' | 'custom';

export default function FinancialAnalytics({ gemId, gemName, gemAmount, gemFrequency, legacyBalance, accent }: Props) {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const { width: screenW } = useWindowDimensions();
  const chartWidth = screenW - 72; // account for padding

  const [range, setRange] = useState<RangeType>('monthly');
  const [logs, setLogs] = useState<GemLog[]>([]);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [sparkData, setSparkData] = useState<{ date: string; amount: number; label: string }[]>([]);
  const [trendData, setTrendData] = useState<number[]>([]);
  const [thisMonthTotal, setThisMonthTotal] = useState(0);
  const [lastMonthTotal, setLastMonthTotal] = useState(0);

  const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  // Load 7-day sparkline + 30-day trend (always, independent of range)
  useEffect(() => {
    const loadCharts = async () => {
      const today = new Date();
      // 7-day sparkline
      const spark7: { date: string; amount: number; label: string }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = subDays(today, i);
        const dateStr = format(d, 'yyyy-MM-dd');
        const dayLogs = await getLogsForRange(gemId, dateStr, dateStr);
        const total = dayLogs.reduce((s, l) => s + l.amount, 0);
        spark7.push({ date: dateStr, amount: total, label: DAYS[d.getDay()] });
      }
      setSparkData(spark7);
      // 30-day trend
      const trend30: number[] = [];
      for (let i = 29; i >= 0; i--) {
        const dateStr = format(subDays(today, i), 'yyyy-MM-dd');
        const dayLogs = await getLogsForRange(gemId, dateStr, dateStr);
        trend30.push(dayLogs.reduce((s, l) => s + l.amount, 0));
      }
      setTrendData(trend30);
    };
    loadCharts();
  }, [gemId]);

  const loadLogs = useCallback(async () => {
    const today = new Date();
    let start: Date, end: Date;
    if (range === 'weekly') {
      start = startOfWeek(today, { weekStartsOn: 1 });
      end = endOfWeek(today, { weekStartsOn: 1 });
    } else if (range === 'monthly') {
      start = startOfMonth(today);
      end = endOfMonth(today);
    } else {
      if (!customStart || !customEnd) return;
      start = new Date(customStart);
      end = new Date(customEnd);
    }
    const data = await getLogsForRange(gemId, format(start, 'yyyy-MM-dd'), format(end, 'yyyy-MM-dd'));
    setLogs(data);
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

  const [showBaseline, setShowBaseline] = useState(false);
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

  const handleShare = async () => {
    const text = [
      `${t('gn.app_name')} — ${gemName}`,
      `${t(`fa.${range}`)}: ${logCount}`,
      `${t('fa.total')}: ₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      `${t('fa.avg_entry')}: ₹${avg.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      `${t('fa.legacy')}: ₹${legacyBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
    ].join('\n');
    await Share.share({ message: text, title: `${gemName} Analytics` });
  };

  const handleExportPDF = async () => {
    // Calculate total logged from all gem logs
    const allLogs = await getLogsForGem(gemId);
    const totalLogged = allLogs.reduce((s, l) => s + l.amount, 0);
    
    const result = await exportAnalyticsPDF(gemId, {
      sparkline: sparkData,
      trend: trendData,
    }, {
      thisMonth: thisMonthTotal,
      lastMonth: lastMonthTotal,
      totalLogged,
      legacyBalance,
    });
    
    if (!result.success) {
      Alert.alert('Export Failed', result.message);
    }
  };

  return (
    <View style={styles.container} testID="financial-analytics">
      {/* 7-Day Sparkline */}
      <View style={[styles.chartCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
        <Text style={[styles.chartLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('fa.last7')}</Text>
        <SparklineChart data={sparkData} accent={accent} width={chartWidth} />
        <Text style={[styles.chartSub, { color: colors.text.secondary, fontWeight: '600' }]}>
          Total: ₹{sparkData.reduce((s, d) => s + d.amount, 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
        </Text>
      </View>

      {/* 30-Day Trend Line */}
      <View style={[styles.chartCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.chartLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('fa.trend30')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.chartLabel, { color: colors.text.secondary, textTransform: 'none', letterSpacing: 0.3 }]}>{t('fa.baseline')}</Text>
            <View style={styles.baselineToggleRow} testID="baseline-toggle-row">
              <TouchableOpacity
                testID="baseline-on-btn"
                style={[
                  styles.baselineToggleBtn,
                  { backgroundColor: showBaseline ? 'rgba(255,255,255,0.85)' : colors.bg.tertiary,
                    borderColor: showBaseline ? 'rgba(255,255,255,0.85)' : colors.border.base },
                ]}
                onPress={() => setShowBaseline(true)}
              >
                <Text style={[styles.baselineToggleText, { color: showBaseline ? '#111' : colors.text.secondary }]}>{t('gn.on')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="baseline-off-btn"
                style={[
                  styles.baselineToggleBtn,
                  { backgroundColor: !showBaseline ? colors.text.tertiary : colors.bg.tertiary,
                    borderColor: !showBaseline ? colors.text.tertiary : colors.border.base },
                ]}
                onPress={() => setShowBaseline(false)}
              >
                <Text style={[styles.baselineToggleText, { color: !showBaseline ? '#fff' : colors.text.secondary }]}>{t('gn.off')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <TrendLineChart data={trendData} accent={accent} width={chartWidth} baselineValue={showBaseline ? gemAmount : undefined} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.chartSub, { color: colors.text.secondary, fontWeight: '600' }]}>
            {trendData.filter(v => v > 0).length} active days · Peak ₹{Math.max(...trendData, 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </Text>
          {showBaseline && gemAmount > 0 && (
            <Text style={[styles.chartSub, { color: 'rgba(255,255,255,0.55)', fontWeight: '600' }]}>
              — ₹{gemAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })} {t('fa.baseline')}
            </Text>
          )}
        </View>
      </View>

      {/* Monthly Comparison Widget */}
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

      {/* Year-over-Year Comparison */}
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

      {/* Range Tabs */}
      <View style={styles.tabRow}>
        {(['weekly', 'monthly', 'custom'] as RangeType[]).map(r => (
          <TouchableOpacity
            key={r} testID={`range-${r}`}
            style={[styles.tab, { backgroundColor: range === r ? accent : colors.bg.card }]}
            onPress={() => { setRange(r); if (r === 'custom') setShowCustom(true); }}
          >
            <Text style={[styles.tabText, { color: range === r ? '#000' : colors.text.primary, fontWeight: range === r ? '700' : '600' }]}>
              {t(`fa.${r}`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={[styles.stat, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.statValue, { color: colors.text.primary }]}>₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
          <Text style={[styles.statLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.total')}</Text>
        </View>
        <View style={[styles.stat, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.statValue, { color: colors.text.primary }]}>{logCount}</Text>
          <Text style={[styles.statLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.entries')}</Text>
        </View>
        <View style={[styles.stat, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.statValue, { color: colors.text.primary }]}>₹{avg.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
          <Text style={[styles.statLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.avg_entry')}</Text>
        </View>
      </View>

      {legacyBalance > 0 && (
        <View style={[styles.legacyRow, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.legacyLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.legacy')}</Text>
          <Text style={[styles.legacyValue, { color: accent }]}>
            ₹{legacyBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </Text>
        </View>
      )}

      <View style={styles.buttonRow}>
        <TouchableOpacity testID="share-analytics-btn" style={[styles.shareBtn, { borderColor: accent }]} onPress={handleShare}>
          <Text style={[styles.shareBtnText, { color: accent }]}>{t('fa.share')}</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="export-analytics-pdf-btn" style={[styles.exportBtn, { backgroundColor: accent }]} onPress={handleExportPDF}>
          <Text style={styles.exportBtnText}>{t('fa.export_pdf')}</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={showCustom} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={[styles.modalBox, { backgroundColor: colors.bg.tertiary }]}>
            <Text style={[styles.modalTitle, { color: colors.text.primary }]}>{t('fa.custom_range')}</Text>
            <TextInput
              testID="custom-start-input"
              style={[styles.modalInput, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder={t('fa.start_ph')}
              placeholderTextColor={colors.text.tertiary}
              value={customStart}
              onChangeText={setCustomStart}
            />
            <TextInput
              testID="custom-end-input"
              style={[styles.modalInput, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder={t('fa.end_ph')}
              placeholderTextColor={colors.text.tertiary}
              value={customEnd}
              onChangeText={setCustomEnd}
            />
            <TouchableOpacity
              testID="apply-custom-range"
              style={[styles.applyBtn, { backgroundColor: accent }]}
              onPress={() => setShowCustom(false)}
            >
              <Text style={styles.applyBtnText}>{t('fa.apply')}</Text>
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
  legacyRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderRadius: 10, padding: 12, borderWidth: 1,
  },
  legacyLabel: { fontSize: 13 },
  legacyValue: { fontSize: 15, fontWeight: '700' },
  shareBtn: { flex: 1, borderWidth: 1.5, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  shareBtnText: { fontWeight: '600', fontSize: 14 },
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
  baselineToggleRow: { flexDirection: 'row', gap: 4 },
  baselineToggleBtn: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1 },
  baselineToggleText: { fontSize: 11, fontWeight: '700' },
});
