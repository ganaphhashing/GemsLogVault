import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, Alert, StyleSheet, SafeAreaView,
  ScrollView, ActivityIndicator
} from 'react-native';
import { exportBackup, importBackup } from '../../services/backup';
import { getHouses, getGems, getLastLogDates } from '../../services/database';
import { isGemOverdue } from '../../utils/overdueUtils';
import { useThemeColors } from '../../hooks/useThemeColors';

export default function SettingsScreen() {
  const colors = useThemeColors();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [overdueCount, setOverdueCount] = useState<number | null>(null);

  useEffect(() => {
    const loadOverdue = async () => {
      try {
        const houses = await getHouses();
        let total = 0;
        for (const h of houses) {
          const gems = await getGems(h.id);
          const activeGems = gems.filter(g => g.status === 'active');
          if (activeGems.length === 0) continue;
          const lastDates = await getLastLogDates(activeGems.map(g => g.id));
          total += activeGems.filter(g => isGemOverdue(g, lastDates[g.id] ?? null)).length;
        }
        setOverdueCount(total);
      } catch { setOverdueCount(0); }
    };
    loadOverdue();
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const result = await exportBackup();
      Alert.alert(result.success ? '✓ Backup Created' : 'Export Failed', result.message);
    } finally { setExporting(false); }
  };

  const handleImport = async () => {
    Alert.alert(
      'Import Backup',
      'This will REPLACE all current data. Only backups made within 72 hours can be restored. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Import', onPress: async () => {
            setImporting(true);
            try {
              const result = await importBackup();
              Alert.alert(result.success ? '✓ Restored' : 'Import Failed', result.message);
            } finally { setImporting(false); }
          }
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text.primary }]}>Settings</Text>

        {/* Eagle's View */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Eagle's View</Text>
          <View style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>Total Overdue Actions</Text>
            <Text style={[
              styles.infoVal,
              { color: overdueCount !== null && overdueCount > 0 ? colors.status.error : colors.text.primary },
            ]}>
              {overdueCount === null ? '…' : overdueCount}
            </Text>
          </View>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            Active gems that have missed their scheduled logging cycle across all houses.
          </Text>
        </View>

        {/* Backup Section */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Local Backup</Text>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            Your data is encrypted with your device fingerprint (AES-256). Backups are tied to this device only.
            The 72-hour freshness rule ensures only recent backups can be restored.
          </Text>

          <TouchableOpacity
            testID="export-backup-btn"
            style={[styles.actionBtn, { backgroundColor: colors.bar.fill }]}
            onPress={handleExport}
            disabled={exporting}
          >
            {exporting ? <ActivityIndicator color="#000" /> : (
              <View>
                <Text style={styles.actionBtnTitle}>Export .glv Backup</Text>
                <Text style={styles.actionBtnSub}>Save encrypted backup to your device</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            testID="import-backup-btn"
            style={[styles.importBtn, { backgroundColor: colors.bg.card, borderColor: colors.bar.fill }]}
            onPress={handleImport}
            disabled={importing}
          >
            {importing ? <ActivityIndicator color={colors.bar.fill} /> : (
              <View>
                <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>Import .glv Backup</Text>
                <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>Restore from a backup file (≤ 72h old)</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Security Section */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Security & Privacy</Text>
          {[
            ['Storage', 'SQLite — Local only'],
            ['Encryption', 'AES-256 (Device Fingerprint)'],
            ['Integrity', 'HMAC-SHA256 signing'],
            ['FIFO Purge', '3-year rolling window'],
            ['Cloud Sync', 'None — Zero cloud'],
            ['Analytics', 'None — Zero telemetry'],
          ].map(([k, v]) => (
            <View key={k} style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.infoKey, { color: colors.text.secondary }]}>{k}</Text>
              <Text style={[styles.infoVal, { color: colors.text.primary }]}>{v}</Text>
            </View>
          ))}
        </View>

        {/* App Info */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>About</Text>
          <View style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>App</Text>
            <Text style={[styles.infoVal, { color: colors.text.primary }]}>GemsLogVault</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>Version</Text>
            <Text style={[styles.infoVal, { color: colors.text.primary }]}>1.0.0</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>Houses</Text>
            <Text style={[styles.infoVal, { color: colors.text.primary }]}>Up to 15</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>Gems/House</Text>
            <Text style={[styles.infoVal, { color: colors.text.primary }]}>Up to 50</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: 20, gap: 20, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  section: {
    borderRadius: 16, padding: 20,
    borderWidth: 1, gap: 12,
  },
  sectionTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600' },
  sectionDesc: { fontSize: 13, lineHeight: 19 },
  actionBtn: {
    borderRadius: 12, padding: 16,
  },
  actionBtnTitle: { color: '#000', fontWeight: '700', fontSize: 15 },
  actionBtnSub: { color: 'rgba(0,0,0,0.6)', fontSize: 12, marginTop: 2 },
  importBtn: {
    borderRadius: 12, padding: 16,
    borderWidth: 1.5,
  },
  importBtnTitle: { fontWeight: '700', fontSize: 15 },
  importBtnSub: { fontSize: 12, marginTop: 2 },
  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8,
    borderBottomWidth: 1,
  },
  infoKey: { fontSize: 13 },
  infoVal: { fontSize: 13, fontWeight: '600' },
});
