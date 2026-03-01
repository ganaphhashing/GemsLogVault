import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, Alert, StyleSheet, SafeAreaView,
  ScrollView, ActivityIndicator
} from 'react-native';
import { exportBackup, importBackup } from '../../services/backup';
import { getHouses, getGems, getLastLogDates } from '../../services/database';
import { isGemOverdue } from '../../utils/overdueUtils';
import { Colors } from '../../constants/Colors';

export default function SettingsScreen() {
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
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Settings</Text>

        {/* Eagle's View */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Eagle's View</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Total Overdue Actions</Text>
            <Text style={[
              styles.infoVal,
              overdueCount !== null && overdueCount > 0 ? { color: Colors.status.error } : null,
            ]}>
              {overdueCount === null ? '…' : overdueCount}
            </Text>
          </View>
          <Text style={styles.sectionDesc}>
            Active gems that have missed their scheduled logging cycle across all houses.
          </Text>
        </View>

        {/* Backup Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Local Backup</Text>
          <Text style={styles.sectionDesc}>
            Your data is encrypted with your device fingerprint (AES-256). Backups are tied to this device only.
            The 72-hour freshness rule ensures only recent backups can be restored.
          </Text>

          <TouchableOpacity
            testID="export-backup-btn"
            style={styles.actionBtn}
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
            style={styles.importBtn}
            onPress={handleImport}
            disabled={importing}
          >
            {importing ? <ActivityIndicator color={Colors.bar.fill} /> : (
              <View>
                <Text style={styles.importBtnTitle}>Import .glv Backup</Text>
                <Text style={styles.importBtnSub}>Restore from a backup file (≤ 72h old)</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Security Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Security & Privacy</Text>
          {[
            ['Storage', 'SQLite — Local only'],
            ['Encryption', 'AES-256 (Device Fingerprint)'],
            ['Integrity', 'HMAC-SHA256 signing'],
            ['FIFO Purge', '3-year rolling window'],
            ['Cloud Sync', 'None — Zero cloud'],
            ['Analytics', 'None — Zero telemetry'],
          ].map(([k, v]) => (
            <View key={k} style={styles.infoRow}>
              <Text style={styles.infoKey}>{k}</Text>
              <Text style={styles.infoVal}>{v}</Text>
            </View>
          ))}
        </View>

        {/* App Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>App</Text>
            <Text style={styles.infoVal}>GemsLogVault</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Version</Text>
            <Text style={styles.infoVal}>1.0.0</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Houses</Text>
            <Text style={styles.infoVal}>Up to 15</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Gems/House</Text>
            <Text style={styles.infoVal}>Up to 50</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg.primary },
  scroll: { padding: 20, gap: 20, paddingBottom: 40 },
  title: { color: Colors.text.primary, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  section: {
    backgroundColor: Colors.bg.tertiary, borderRadius: 16, padding: 20,
    borderWidth: 1, borderColor: Colors.border.subtle, gap: 12,
  },
  sectionTitle: { color: Colors.text.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600' },
  sectionDesc: { color: Colors.text.tertiary, fontSize: 13, lineHeight: 19 },
  actionBtn: {
    backgroundColor: Colors.bar.fill, borderRadius: 12, padding: 16,
  },
  actionBtnTitle: { color: '#000', fontWeight: '700', fontSize: 15 },
  actionBtnSub: { color: 'rgba(0,0,0,0.6)', fontSize: 12, marginTop: 2 },
  importBtn: {
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 16,
    borderWidth: 1.5, borderColor: Colors.bar.fill,
  },
  importBtnTitle: { color: Colors.bar.fill, fontWeight: '700', fontSize: 15 },
  importBtnSub: { color: Colors.text.tertiary, fontSize: 12, marginTop: 2 },
  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: Colors.border.subtle,
  },
  infoKey: { color: Colors.text.secondary, fontSize: 13 },
  infoVal: { color: Colors.text.primary, fontSize: 13, fontWeight: '600' },
});
