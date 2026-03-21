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
  const [todayData, setTodayData] = useState<Record<number, TodayData>>({});
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const houseIdNum = Number(houseId);

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const locale = i18n.language || 'en';
  const todayFormatted = now.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const generatedAt = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  useEffect(() => {
    const load = async () => {
      const currentHouse = await getHouse(houseIdNum);
      setHouse(currentHouse);
      const g = await getGems(houseIdNum);
      const activeGems = g.filter(gem => gem.status !== 'draft');
      setGems(activeGems);
      const todayMap: Record<number, TodayData> = {};
      for (const gem of activeGems) {
        const tLogs = await getLogsForRange(gem.id, todayStr, todayStr);
        const allHist = await getLogsForGem(gem.id);
        const prevLogs = allHist.filter(l => l.log_date < todayStr);
        const legacyBal = gem.legacy_balance ?? 0;
        const legacyCreditBal = (gem as any).legacy_credit_balance ?? 0;
        const bfOut = legacyBal + prevLogs
          .filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status === 'completed')
          .reduce((s, l) => s + (l.amount ?? 0), 0);
        const bfCred = legacyCreditBal + prevLogs
          .filter(l => (l.log_type ?? 'status') === 'credit')
          .reduce((s, l) => s + (l.credit_amount ?? 0), 0);
        todayMap[gem.id] = {
          statusLog: tLogs.find(l => (l.log_type ?? 'status') === 'status' && l.log_status !== 'system') ?? null,
          creditLog: tLogs.find(l => (l.log_type ?? 'status') === 'credit') ?? null,
          bfNet: bfCred - bfOut,
        };
      }
      setTodayData(todayMap);
      setLoading(false);
    };
    load();
  }, [houseIdNum]);

  const theme = THEMES[house?.theme_index ?? (houseIdNum % THEMES.length)] ?? THEMES[0];

  const doneCount = gems.filter(g => todayData[g.id]?.statusLog?.log_status === 'completed').length;
  const missedCount = gems.filter(g => todayData[g.id]?.statusLog?.log_status === 'missed').length;
  const unloggedCount = gems.filter(g => !todayData[g.id]?.statusLog).length;
  const totalCount = gems.length;
  const executionPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  // Sort: Done (0) → Missed (1) → Unlogged (2)
  const sortedGems = useMemo(() => {
    const ord = (id: number) => {
      const s = todayData[id]?.statusLog?.log_status;
      if (s === 'completed') return 0;
      if (s === 'missed') return 1;
      return 2;
    };
    return [...gems].sort((a, b) => ord(a.id) - ord(b.id));
  }, [gems, todayData]);

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const result = await exportHouseUnifiedPDF(houseIdNum);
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
        {/* ── Summary bar ── */}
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
            : sortedGems.map(g => (
              <MasterRow
                key={g.id}
                gem={g}
                statusLog={todayData[g.id]?.statusLog ?? null}
                creditLog={todayData[g.id]?.creditLog ?? null}
                t={t}
                colors={colors}
                bfNet={todayData[g.id]?.bfNet ?? 0}
              />
            ))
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
  summaryBar: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  table: { borderRadius: 12, overflow: 'hidden', borderWidth: 1 },
  tableHeader: {},
  masterRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1 },
  headerCell: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 9 },
  emptyRow: { padding: 12, fontSize: 13 },
  footer: { fontSize: 11, textAlign: 'center', marginTop: 8 },
});
