import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, SafeAreaView, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getGems, getLogsForGem, getAudit, Gem, GemLog, AuditEntry } from '../../../services/database';
import { getDeviceFingerprint } from '../../../services/crypto';
import { THEMES } from '../../../constants/Themes';
import { Colors } from '../../../constants/Colors';

function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

function TableRow({ cols, header }: { cols: string[]; header?: boolean }) {
  return (
    <View style={[styles.tableRow, header && styles.tableHeader]}>
      {cols.map((c, i) => (
        <Text key={i} style={[styles.tableCell, header && styles.tableCellHeader, i === 0 ? { flex: 2 } : { flex: 1 }]} numberOfLines={2}>
          {c}
        </Text>
      ))}
    </View>
  );
}

export default function HouseReport() {
  const { houseId } = useLocalSearchParams<{ houseId: string }>();
  const router = useRouter();
  const [gems, setGems] = useState<Gem[]>([]);
  const [allLogs, setAllLogs] = useState<Record<number, GemLog[]>>({});
  const [allAudit, setAllAudit] = useState<Record<number, AuditEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const houseIdNum = Number(houseId);

  useEffect(() => {
    const load = async () => {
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

  const theme = THEMES[houseIdNum % THEMES.length] ?? THEMES[0];

  if (loading) {
    return <View style={styles.loading}><ActivityIndicator size="large" color={theme.accent} /></View>;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity testID="report-back-btn" onPress={() => router.back()}>
          <Text style={[styles.backBtn, { color: theme.accent }]}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>House #{String(houseIdNum).padStart(2, '0')} Report</Text>
        <Text style={styles.headerSub}>{gems.length} active gems · Drafts excluded</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Table 1: Intent */}
        <SectionTitle title="1. Intent Table" />
        <View style={styles.table} testID="report-intent-table">
          <TableRow cols={['Gem Name', 'Amount', 'Frequency', 'Start Date']} header />
          {gems.length === 0 ? (
            <Text style={styles.emptyRow}>No active gems.</Text>
          ) : gems.map(g => (
            <TableRow key={g.id} cols={[
              `#${String(g.gem_index).padStart(2, '0')} ${g.name}`,
              `₹${g.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
              g.frequency,
              g.start_date || '—',
            ]} />
          ))}
        </View>

        {/* Table 2: Execution */}
        <SectionTitle title="2. Execution Table" />
        <View style={styles.table} testID="report-execution-table">
          <TableRow cols={['Gem Name', 'Entries', 'Total (₹)']} header />
          {gems.map(g => {
            const logs = allLogs[g.id] || [];
            const total = logs.reduce((s, l) => s + l.amount, 0);
            return (
              <TableRow key={g.id} cols={[
                g.name,
                String(logs.length),
                `₹${total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
              ]} />
            );
          })}
        </View>

        {/* Table 3: Financials — Monthly Breakdown */}
        <SectionTitle title="3. Financial Summary" />
        <View style={styles.table} testID="report-financials-table">
          <TableRow cols={['Gem Name', 'Logged', 'Legacy', 'Lifetime']} header />
          {gems.map(g => {
            const logs = allLogs[g.id] || [];
            const logged = logs.reduce((s, l) => s + l.amount, 0);
            const lifetime = logged + g.legacy_balance;
            return (
              <TableRow key={g.id} cols={[
                g.name,
                `₹${logged.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
                `₹${g.legacy_balance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
                `₹${lifetime.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
              ]} />
            );
          })}
        </View>

        {/* Table 4: Activity */}
        <SectionTitle title="4. Activity Log" />
        <View style={styles.table} testID="report-activity-table">
          <TableRow cols={['Gem', 'Action', 'Date']} header />
          {gems.flatMap(g => (allAudit[g.id] || []).slice(0, 5).map(a => (
            <TableRow key={a.id} cols={[
              g.name,
              a.action,
              new Date(a.timestamp).toLocaleDateString('en-IN'),
            ]} />
          ))).slice(0, 30)}
        </View>

        <Text style={styles.footer}>
          Report generated {new Date().toLocaleString('en-IN')} · All amounts in INR
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg.primary },
  loading: { flex: 1, backgroundColor: Colors.bg.primary, alignItems: 'center', justifyContent: 'center' },
  header: { padding: 20, gap: 4, borderBottomWidth: 1, borderBottomColor: Colors.border.subtle },
  backBtn: { fontSize: 15, marginBottom: 4 },
  headerTitle: { color: Colors.text.primary, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  headerSub: { color: Colors.text.tertiary, fontSize: 13 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  sectionTitle: { color: Colors.text.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600', marginTop: 8 },
  table: { backgroundColor: Colors.bg.tertiary, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border.subtle },
  tableRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border.subtle },
  tableHeader: { backgroundColor: 'rgba(255,255,255,0.05)' },
  tableCell: { color: Colors.text.primary, fontSize: 12 },
  tableCellHeader: { color: Colors.text.secondary, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 },
  emptyRow: { color: Colors.text.tertiary, padding: 12, fontSize: 13 },
  footer: { color: Colors.text.tertiary, fontSize: 11, textAlign: 'center', marginTop: 16 },
});
