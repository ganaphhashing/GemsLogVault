import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, SafeAreaView, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import i18n from '../../../i18n/index';
import { getHouse, getGems, getLogsForGem, getLogsForRange, getAudit, Gem, GemLog, AuditEntry, House } from '../../../services/database';
import { exportHouseUnifiedPDF } from '../../../services/pdfExport';
import { THEMES } from '../../../constants/Themes';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { roundCurrency } from '../../../utils/currency';

interface TodayData {
  statusLog: GemLog | null;
  creditLog: GemLog | null;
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

function TableRow({ cols, header, firstFlex }: { cols: string[]; header?: boolean; firstFlex?: number }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.tableRow, header && styles.tableHeader, { borderBottomColor: colors.border.subtle }, header && { backgroundColor: colors.bg.card }]}>
      {cols.map((c, i) => (
        <Text
          key={i}
          style={[
            styles.tableCell,
            header && styles.tableCellHeader,
            { color: header ? colors.text.secondary : colors.text.primary },
            i === 0 ? { flex: firstFlex ?? 2 } : { flex: 1 },
          ]}
          numberOfLines={3}
        >
          {c || '—'}
        </Text>
      ))}
    </View>
  );
}

function TodayRow({ gem, statusLog, creditLog, t, colors }: {
  gem: Gem; statusLog: GemLog | null; creditLog: GemLog | null;
  t: (key: string) => string; colors: any;
}) {
  const locale = i18n.language || 'en';
  const isFinancial = (gem.is_financial ?? 1) !== 0;
  const statusColor = !statusLog ? '#d97706'
    : statusLog.log_status === 'completed' ? '#16a34a' : '#dc2626';
  const rowBg = !statusLog ? 'rgba(251,191,36,0.07)'
    : statusLog.log_status === 'completed' ? 'rgba(34,197,94,0.07)' : 'rgba(239,68,68,0.07)';
  const statusText = !statusLog ? t('rp.status_unlogged')
    : statusLog.log_status === 'completed' ? t('ca.status_done') : t('ca.status_missed');

  // Plan
  let planText = '—';
  if (isFinancial) {
    planText = `₹${roundCurrency(gem.amount).toFixed(2)}`;
    const qty = gem.quantity ?? 1;
    if (qty > 1) planText += ` ×${qty % 1 === 0 ? qty : qty.toFixed(2)}`;
  } else {
    const ch1Label = gem.ch1_label || t('ca.channel_1_default');
    const ch1Target = gem.ch1_target;
    if (ch1Target > 0) planText = `${ch1Label}: ${ch1Target}`;
  }

  // Logged
  let loggedText = '—';
  if (statusLog?.log_status === 'completed') {
    if (isFinancial) {
      const amt = statusLog.amount ?? 0;
      const qty = statusLog.quantity ?? 0;
      loggedText = `₹${roundCurrency(amt).toFixed(2)}`;
      if (qty > 0) loggedText += ` ×${qty % 1 === 0 ? qty : qty.toFixed(2)}`;
    } else {
      const v1 = statusLog.val1 ?? 0;
      const v2 = statusLog.val2 ?? 0;
      const ch1Label = gem.ch1_label || t('ca.channel_1_default');
      const ch2Label = gem.ch2_label || t('ca.channel_2_default');
      const ch1Enabled = (gem.ch1_enabled ?? 0) !== 0;
      const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
      const parts: string[] = [];
      if (ch1Enabled && v1 !== 0) parts.push(`${ch1Label}: ${v1}`);
      if (ch2Enabled && v2 !== 0) parts.push(`${ch2Label}: ${v2}`);
      loggedText = parts.length > 0 ? parts.join(', ') : t('ca.status_done');
    }
  } else if (statusLog?.log_status === 'missed') {
    loggedText = t('ca.status_missed');
  }

  // Net
  let netText = '—';
  let netColor = colors.text.secondary;
  const creditAmt = creditLog?.credit_amount ?? 0;
  if (statusLog || creditAmt !== 0) {
    const actExpense = statusLog?.log_status === 'completed' ? (statusLog.amount ?? 0) : 0;
    const actPenalty = Math.abs(statusLog?.penalty_amount ?? 0);
    const net = creditAmt - actExpense - actPenalty;
    if (isFinancial) {
      netText = `${net >= 0 ? '+' : ''}₹${roundCurrency(Math.abs(net)).toFixed(2)}`;
      netColor = net >= 0 ? '#16a34a' : '#dc2626';
    } else if (creditAmt !== 0) {
      netText = `+${creditAmt % 1 === 0 ? creditAmt : creditAmt.toFixed(2)}`;
      netColor = '#0891b2';
    }
  }

  const loggedAt = statusLog?.created_at
    ? (() => {
        const d = new Date(statusLog.created_at);
        const h = d.getHours(); const m = d.getMinutes();
        return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
      })()
    : '';

  return (
    <View style={[styles.tableRow, { borderBottomColor: colors.border.subtle, backgroundColor: rowBg }]}>
      <View style={{ flex: 2 }}>
        <Text style={[styles.tableCell, { color: colors.text.primary, fontWeight: '600' }]} numberOfLines={2}>
          #{String(gem.gem_index).padStart(2, '0')} {gem.name}
        </Text>
        <Text style={{ fontSize: 10, color: statusColor, fontWeight: '700', marginTop: 2 }}>{statusText}</Text>
        {loggedAt ? <Text style={{ fontSize: 10, color: colors.text.tertiary }}>{loggedAt}</Text> : null}
      </View>
      <Text style={[styles.tableCell, { flex: 1, color: colors.text.secondary, fontSize: 11 }]} numberOfLines={3}>{planText}</Text>
      <Text style={[styles.tableCell, { flex: 1, color: '#16a34a', fontSize: 11 }]} numberOfLines={3}>{loggedText}</Text>
      <Text style={[styles.tableCell, { flex: 1, fontWeight: '700', fontSize: 11, color: netColor }]} numberOfLines={2}>{netText}</Text>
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
  const [allLogs, setAllLogs] = useState<Record<number, GemLog[]>>({});
  const [todayData, setTodayData] = useState<Record<number, TodayData>>({});
  const [allAudit, setAllAudit] = useState<Record<number, AuditEntry[]>>({});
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
      const logMap: Record<number, GemLog[]> = {};
      const todayMap: Record<number, TodayData> = {};
      const auditMap: Record<number, AuditEntry[]> = {};
      for (const gem of activeGems) {
        logMap[gem.id] = await getLogsForGem(gem.id);
        const tLogs = await getLogsForRange(gem.id, todayStr, todayStr);
        todayMap[gem.id] = {
          statusLog: tLogs.find(l => (l.log_type ?? 'status') === 'status' && l.log_status !== 'system') ?? null,
          creditLog: tLogs.find(l => (l.log_type ?? 'status') === 'credit') ?? null,
        };
        auditMap[gem.id] = await getAudit(gem.id);
      }
      setAllLogs(logMap);
      setTodayData(todayMap);
      setAllAudit(auditMap);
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
    return <View style={[styles.loading, { backgroundColor: colors.bg.primary }]}><ActivityIndicator size="large" color={theme.accent} /></View>;
  }

  const flatAudit = gems
    .flatMap(g => (allAudit[g.id] || []).slice(0, 5).map(a => ({ gemName: g.name, audit: a })))
    .sort((a, b) => b.audit.timestamp - a.audit.timestamp)
    .slice(0, 30);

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
              {t('gn.house_badge', { n: String(houseIdNum).padStart(2, '0') })}{house?.name ? ` · ${house.name}` : ''}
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
            <SummaryCard label={t('ca.status_done')} value={doneCount} color="#16a34a" />
            <SummaryCard label={t('ca.status_missed')} value={missedCount} color="#dc2626" />
            <SummaryCard label={t('rp.unlogged')} value={unloggedCount} color="#d97706" />
            <SummaryCard label={t('rp.exec_pct')} value={`${executionPct}%`} color="#0891b2" />
          </View>
        </ScrollView>

        {/* ── Today's Activity (no section heading, just column headers) ── */}
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-today-table">
          <TableRow cols={[t('rp.col_gem_name'), t('rp.plan'), t('fa.tbl_logged'), t('rp.net_today')]} header firstFlex={2} />
          {gems.length === 0
            ? <Text style={[styles.emptyRow, { color: colors.text.tertiary }]}>—</Text>
            : gems.map(g => (
              <TodayRow
                key={g.id}
                gem={g}
                statusLog={todayData[g.id]?.statusLog ?? null}
                creditLog={todayData[g.id]?.creditLog ?? null}
                t={t}
                colors={colors}
              />
            ))
          }
        </View>

        {/* ── Gem Overview (no section heading) ── */}
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-intent-table">
          <TableRow cols={[t('rp.col_gem_name'), t('rp.col_amount'), t('rp.col_frequency'), t('rp.col_entries'), t('rp.col_total')]} header />
          {gems.length === 0
            ? <Text style={[styles.emptyRow, { color: colors.text.tertiary }]}>—</Text>
            : gems.map(g => {
              const logs = (allLogs[g.id] || []).filter(l => l.log_status !== 'system' && (l.log_type ?? 'status') === 'status');
              const total = roundCurrency(logs.filter(l => l.log_status === 'completed').reduce((s, l) => s + (l.amount ?? 0), 0));
              const isFin = (g.is_financial ?? 1) !== 0;
              return (
                <TableRow key={g.id} cols={[
                  `#${String(g.gem_index).padStart(2, '0')} ${g.name}`,
                  isFin ? `₹${roundCurrency(g.amount).toFixed(2)}` : '—',
                  g.frequency === 'select_days' && g.frequency_details
                    ? g.frequency_details.split(',').map((d: string) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(d)]).filter(Boolean).join(', ')
                    : g.frequency,
                  String(logs.length),
                  isFin ? `₹${total.toFixed(2)}` : '—',
                ]} />
              );
            })
          }
        </View>

        {/* ── Financial Summary (no section heading) ── */}
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-financials-table">
          <TableRow cols={[t('rp.col_gem_name'), t('rp.col_logged'), t('rp.col_legacy'), t('rp.col_lifetime')]} header />
          {gems.map(g => {
            const logs = (allLogs[g.id] || []).filter(l => l.log_status === 'completed' && (l.log_type ?? 'status') === 'status');
            const logged = roundCurrency(logs.reduce((s, l) => s + (l.amount ?? 0), 0));
            const lifetime = roundCurrency(logged + g.legacy_balance);
            const isFin = (g.is_financial ?? 1) !== 0;
            return (
              <TableRow key={g.id} cols={[
                g.name,
                isFin ? `₹${logged.toFixed(2)}` : '—',
                isFin ? `₹${g.legacy_balance.toFixed(2)}` : '—',
                isFin ? `₹${lifetime.toFixed(2)}` : '—',
              ]} />
            );
          })}
        </View>

        {/* ── Activity Log (no section heading) ── */}
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-activity-table">
          <TableRow cols={[t('rp.col_gem'), t('rp.col_action'), t('rp.col_date')]} header firstFlex={1} />
          {flatAudit.length === 0
            ? <Text style={[styles.emptyRow, { color: colors.text.tertiary }]}>—</Text>
            : flatAudit.map(({ gemName, audit: a }) => (
              <TableRow key={a.id} cols={[gemName, a.action, new Date(a.timestamp).toLocaleDateString(locale)]} firstFlex={1} />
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
  tableRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1 },
  tableHeader: {},
  tableCell: { fontSize: 12 },
  tableCellHeader: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 },
  emptyRow: { padding: 12, fontSize: 13 },
  footer: { fontSize: 11, textAlign: 'center', marginTop: 8 },
});
