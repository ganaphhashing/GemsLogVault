import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, SafeAreaView, ActivityIndicator, Alert, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import * as XLSX from 'xlsx';
import { useTranslation } from 'react-i18next';
import { getHouses, getGems, getLogsForGem, getAudit, Gem, GemLog, AuditEntry, House } from '../../../services/database';
import { getDeviceFingerprint } from '../../../services/crypto';
import { THEMES } from '../../../constants/Themes';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { roundCurrency } from '../../../utils/currency';

function SectionTitle({ title }: { title: string }) {
  const colors = useThemeColors();
  return <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{title}</Text>;
}

function TableRow({ cols, header }: { cols: string[]; header?: boolean }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.tableRow, header && styles.tableHeader, { borderBottomColor: colors.border.subtle }, header && { backgroundColor: colors.bg.card }]}>
      {cols.map((c, i) => (
        <Text key={i} style={[styles.tableCell, header && styles.tableCellHeader, { color: header ? colors.text.secondary : colors.text.primary }, i === 0 ? { flex: 2 } : { flex: 1 }]} numberOfLines={2}>
          {c}
        </Text>
      ))}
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
  const [allAudit, setAllAudit] = useState<Record<number, AuditEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const houseIdNum = Number(houseId);

  useEffect(() => {
    const load = async () => {
      // Get house details
      const houses = await getHouses();
      const currentHouse = houses.find(h => h.id === houseIdNum);
      setHouse(currentHouse || null);
      
      const g = await getGems(houseIdNum);
      const activeGems = g.filter(gem => gem.status !== 'draft');
      setGems(activeGems);
      const logMap: Record<number, GemLog[]> = {};
      const auditMap: Record<number, AuditEntry[]> = {};
      for (const gem of activeGems) {
        logMap[gem.id] = await getLogsForGem(gem.id);
        auditMap[gem.id] = await getAudit(gem.id);
      }
      setAllLogs(logMap);
      setAllAudit(auditMap);
      setLoading(false);
    };
    load();
  }, [houseIdNum]);

  const theme = THEMES[house?.theme_index ?? (houseIdNum % THEMES.length)] ?? THEMES[0];

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const fp = await getDeviceFingerprint();
      const maskedId = fp.length >= 8 ? `${fp.slice(0, 4)}****${fp.slice(-4)}` : '****';
      const timestamp = new Date().toLocaleString('en-IN');

      const intentRows = gems.map(g =>
        `<tr><td>#${String(g.gem_index).padStart(2, '0')} ${g.name}</td><td>₹${g.amount.toLocaleString('en-IN')}</td><td>${g.frequency}</td><td>${g.start_date || '—'}</td></tr>`
      ).join('');

      const execRows = gems.map(g => {
        const logs = allLogs[g.id] || [];
        const total = logs.reduce((s, l) => s + l.amount, 0);
        return `<tr><td>${g.name}</td><td>${logs.length}</td><td>₹${total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td></tr>`;
      }).join('');

      const finRows = gems.map(g => {
        const logs = allLogs[g.id] || [];
        const logged = roundCurrency(logs.reduce((s, l) => s + (l.amount ?? 0), 0));
        const lifetime = roundCurrency(logged + g.legacy_balance);
        return `<tr><td>${g.name}</td><td>₹${logged.toFixed(2)}</td><td>₹${g.legacy_balance.toFixed(2)}</td><td>₹${lifetime.toFixed(2)}</td></tr>`;
      }).join('');

      const actRows = gems.flatMap(g =>
        (allAudit[g.id] || []).slice(0, 5).map(a =>
          `<tr><td>${g.name}</td><td>${a.action}</td><td>${a.details}</td><td>${new Date(a.timestamp).toLocaleDateString('en-IN')}</td></tr>`
        )
      ).slice(0, 50).join('');

      const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 24px; }
  h1 { color: ${theme.gradientStart}; font-size: 22px; margin-bottom: 4px; }
  h2 { font-size: 14px; color: #555; margin: 20px 0 8px; text-transform: uppercase; letter-spacing: 1px; }
  .description { color: #555; font-size: 13px; font-style: italic; margin: 8px 0 16px; padding: 12px 16px; background: #f8f8f8; border-left: 3px solid ${theme.gradientStart}; border-radius: 4px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
  th { background: ${theme.gradientStart}; color: white; padding: 8px 10px; text-align: left; font-size: 11px; }
  td { padding: 7px 10px; border-bottom: 1px solid #eee; }
  tr:nth-child(even) { background: #f9f9f9; }
  .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #ddd; font-size: 10px; color: #888; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: bold; }
</style></head><body>
<h1>${t('gn.app_name')} — ${t('gn.house_badge', { n: String(houseIdNum).padStart(2, '0') })}${house?.name ? ` · ${house.name}` : ''}</h1>
<p style="color:#777;font-size:12px;">${t('rp.active_gems', { n: gems.length })}</p>
${house?.description ? `<div class="description">${house.description}</div>` : ''}

<h2>${t('rp.section_intent')}</h2>
<table><tr><th>${t('rp.col_gem_name')}</th><th>${t('rp.col_amount')}</th><th>${t('rp.col_frequency')}</th><th>${t('rp.col_start_date')}</th></tr>${intentRows || `<tr><td colspan="4">${t('rp.no_active_gems')}</td></tr>`}</table>

<h2>${t('rp.section_execution')}</h2>
<table><tr><th>${t('rp.col_gem_name')}</th><th>${t('rp.col_entries')}</th><th>${t('rp.col_total')}</th></tr>${execRows || `<tr><td colspan="3">${t('rp.no_data')}</td></tr>`}</table>

<h2>${t('rp.section_financial')}</h2>
<table><tr><th>${t('rp.col_gem_name')}</th><th>${t('rp.col_logged')} (₹)</th><th>${t('rp.col_legacy')} (₹)</th><th>${t('rp.col_lifetime')} (₹)</th></tr>${finRows || `<tr><td colspan="4">${t('rp.no_data')}</td></tr>`}</table>

<h2>${t('rp.section_activity')}</h2>
<table><tr><th>${t('rp.col_gem')}</th><th>${t('rp.col_action')}</th><th>${t('rp.col_date')}</th></tr>${actRows || `<tr><td colspan="3">${t('rp.no_activity')}</td></tr>`}</table>

<div class="footer">
  ${t('gn.app_name')} &nbsp;|&nbsp; Device ID: ${maskedId} &nbsp;|&nbsp; ${timestamp}
</div>
</body></html>`;

      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: t('gn.app_name') });
      } else {
        Alert.alert(t('rp.saved'), `PDF saved to: ${uri}`);
      }
    } catch (e: any) {
      Alert.alert(t('rp.export_failed'), e.message || 'Could not generate PDF.');
    } finally {
      setExporting(false);
    }
  };

  /** Build the flat log data array used for both CSV and Excel */
  const buildLogRows = () => {
    const rows: Record<string, string | number>[] = [];
    for (const g of gems) {
      const logs = allLogs[g.id] || [];
      for (const l of logs) {
        rows.push({
          'House': house?.name || String(houseIdNum),
          'Gem #': `#${String(g.gem_index).padStart(2, '0')}`,
          'Gem Name': g.name,
          'Date': l.log_date,
          'Status': l.log_status,
          'Amount (₹)': roundCurrency(l.amount),
          'Quantity': roundCurrency(l.quantity ?? 0),
          'Penalty Amount (₹)': roundCurrency(l.penalty_amount ?? 0),
          'Penalty Quantity': roundCurrency(l.penalty_quantity ?? 0),
          'Adjustment (₹)': roundCurrency(l.adjustment ?? 0),
          'Effective (₹)': roundCurrency((l.amount ?? 0) + (l.adjustment ?? 0)),
          'Notes': l.notes || '',
        });
      }
    }
    return rows;
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const rows = buildLogRows();
      if (rows.length === 0) { Alert.alert(t('rp.no_data_title'), t('rp.no_logs')); return; }
      const headers = Object.keys(rows[0]);
      const csvContent = [
        headers.join(','),
        ...rows.map(r => headers.map(h => `"${String(r[h]).replace(/"/g, '""')}"`).join(','))
      ].join('\n');
      const fname = `${t('gn.app_name')}_${house?.name || houseId}_${new Date().toISOString().slice(0, 10)}.csv`;
      if (Platform.OS === 'web') {
        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = fname; a.click();
        URL.revokeObjectURL(url);
      } else {
        const uri = FileSystem.documentDirectory + fname;
        await FileSystem.writeAsStringAsync(uri, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: t('gn.app_name') });
        else Alert.alert(t('rp.saved'), `CSV saved to: ${uri}`);
      }
    } catch (e: any) {
      Alert.alert(t('rp.export_failed'), e.message || 'Could not generate CSV.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const rows = buildLogRows();
      if (rows.length === 0) { Alert.alert(t('rp.no_data_title'), t('rp.no_logs')); return; }
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Logs');
      const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
      const fname = `${t('gn.app_name')}_${house?.name || houseId}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      if (Platform.OS === 'web') {
        const byteArr = Uint8Array.from(atob(wbout), c => c.charCodeAt(0));
        const blob = new Blob([byteArr], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = fname; a.click();
        URL.revokeObjectURL(url);
      } else {
        const uri = FileSystem.documentDirectory + fname;
        await FileSystem.writeAsStringAsync(uri, wbout, { encoding: FileSystem.EncodingType.Base64 });
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) await Sharing.shareAsync(uri, { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', dialogTitle: t('gn.app_name') });
        else Alert.alert(t('rp.saved'), `Excel saved to: ${uri}`);
      }
    } catch (e: any) {
      Alert.alert(t('rp.export_failed'), e.message || 'Could not generate Excel file.');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return <View style={[styles.loading, { backgroundColor: colors.bg.primary }]}><ActivityIndicator size="large" color={theme.accent} /></View>;
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      <View style={[styles.header, { borderBottomColor: colors.border.subtle }]}>
        <TouchableOpacity testID="report-back-btn" onPress={() => router.back()}>
          <Text style={[styles.backBtn, { color: theme.accent }]}>{t('rp.back')}</Text>
        </TouchableOpacity>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.text.primary }]}>{t('gn.house_badge', { n: String(houseIdNum).padStart(2, '0') })}{house?.name ? ` · ${house.name}` : ''}</Text>
            <Text style={[styles.headerSub, { color: colors.text.tertiary }]}>{t('rp.active_gems', { n: gems.length })}</Text>
            {house?.description && (
              <Text style={[styles.headerDesc, { color: colors.text.secondary }]}>{house.description}</Text>
            )}
          </View>
          <View style={styles.exportBtns}>
            <TouchableOpacity
              testID="export-pdf-btn"
              style={[styles.pdfBtn, { backgroundColor: theme.accent }]}
              onPress={handleExportPDF}
              disabled={exporting}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <Text style={styles.pdfBtnText}>PDF</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              testID="export-csv-btn"
              style={[styles.pdfBtn, { backgroundColor: '#22C55E' }]}
              onPress={handleExportCSV}
              disabled={exporting}
            >
              <Text style={styles.pdfBtnText}>CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="export-excel-btn"
              style={[styles.pdfBtn, { backgroundColor: '#3B82F6' }]}
              onPress={handleExportExcel}
              disabled={exporting}
            >
              <Text style={styles.pdfBtnText}>Excel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Table 1: Intent */}
        <SectionTitle title={t('rp.section_intent')} />
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-intent-table">
          <TableRow cols={[t('rp.col_gem_name'), t('rp.col_amount'), t('rp.col_frequency'), t('rp.col_start_date')]} header />
          {gems.length === 0 ? (
            <Text style={[styles.emptyRow, { color: colors.text.tertiary }]}>{t('rp.no_active_gems')}</Text>
          ) : gems.map(g => (
            <TableRow key={g.id} cols={[
              `#${String(g.gem_index).padStart(2, '0')} ${g.name}`,
              `₹${roundCurrency(g.amount).toFixed(2)}`,
              g.frequency === 'select_days' && g.frequency_details
                ? g.frequency_details.split(',').map((d: string) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(d)]).filter(Boolean).join(', ')
                : g.frequency,
              g.start_date || '—',
            ]} />
          ))}
        </View>

        {/* Table 2: Execution */}
        <SectionTitle title={t('rp.section_execution')} />
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-execution-table">
          <TableRow cols={[t('rp.col_gem_name'), t('rp.col_entries'), t('rp.col_total')]} header />
          {gems.map(g => {
            const logs = allLogs[g.id] || [];
            const total = roundCurrency(logs.reduce((s, l) => s + (l.amount ?? 0), 0));
            return (
              <TableRow key={g.id} cols={[
                g.name,
                String(logs.length),
                `₹${total.toFixed(2)}`,
              ]} />
            );
          })}
        </View>

        {/* Table 3: Financials */}
        <SectionTitle title={t('rp.section_financial')} />
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-financials-table">
          <TableRow cols={[t('rp.col_gem_name'), t('rp.col_logged'), t('rp.col_legacy'), t('rp.col_lifetime')]} header />
          {gems.map(g => {
            const logs = allLogs[g.id] || [];
            const logged = roundCurrency(logs.reduce((s, l) => s + (l.amount ?? 0), 0));
            const lifetime = roundCurrency(logged + g.legacy_balance);
            return (
              <TableRow key={g.id} cols={[
                g.name,
                `₹${logged.toFixed(2)}`,
                `₹${g.legacy_balance.toFixed(2)}`,
                `₹${lifetime.toFixed(2)}`,
              ]} />
            );
          })}
        </View>

        {/* Table 4: Activity */}
        <SectionTitle title={t('rp.section_activity')} />
        <View style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="report-activity-table">
          <TableRow cols={[t('rp.col_gem'), t('rp.col_action'), t('rp.col_date')]} header />
          {gems.flatMap(g => (allAudit[g.id] || []).slice(0, 5).map(a => (
            <TableRow key={a.id} cols={[
              g.name,
              a.action,
              new Date(a.timestamp).toLocaleDateString('en-IN'),
            ]} />
          ))).slice(0, 30)}
        </View>

        <Text style={[styles.footer, { color: colors.text.tertiary }]}>
          {t('rp.footer', { time: new Date().toLocaleString('en-IN') })}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { padding: 20, gap: 4, borderBottomWidth: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  backBtn: { fontSize: 15, marginBottom: 4 },
  headerTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  headerSub: { fontSize: 13 },
  headerDesc: { fontSize: 13, fontStyle: 'italic', marginTop: 8, lineHeight: 18 },
  pdfBtn: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, alignItems: 'center', justifyContent: 'center', minWidth: 56 },
  pdfBtnText: { color: '#000', fontWeight: '700', fontSize: 12 },
  exportBtns: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  sectionTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600', marginTop: 8 },
  table: { borderRadius: 12, overflow: 'hidden', borderWidth: 1 },
  tableRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1 },
  tableHeader: {},
  tableCell: { fontSize: 12 },
  tableCellHeader: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 },
  emptyRow: { padding: 12, fontSize: 13 },
  footer: { fontSize: 11, textAlign: 'center', marginTop: 16 },
});
