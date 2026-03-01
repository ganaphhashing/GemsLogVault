import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Share, TextInput, Modal, ScrollView } from 'react-native';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { Colors } from '../../constants/Colors';
import { getLogsForRange, GemLog } from '../../services/database';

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
  const [range, setRange] = useState<RangeType>('monthly');
  const [logs, setLogs] = useState<GemLog[]>([]);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [showCustom, setShowCustom] = useState(false);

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

  const total = logs.reduce((s, l) => s + l.amount, 0);
  const logCount = logs.length;
  const avg = logCount > 0 ? total / logCount : 0;

  const handleShare = async () => {
    const text = [
      `GemsLogVault — ${gemName}`,
      `Period: ${range.charAt(0).toUpperCase() + range.slice(1)}`,
      `Entries: ${logCount}`,
      `Total: ₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      `Avg/Day: ₹${avg.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      `Legacy Balance: ₹${legacyBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
    ].join('\n');
    await Share.share({ message: text, title: `${gemName} Analytics` });
  };

  return (
    <View style={styles.container} testID="financial-analytics">
      <View style={styles.tabRow}>
        {(['weekly', 'monthly', 'custom'] as RangeType[]).map(r => (
          <TouchableOpacity
            key={r} testID={`range-${r}`}
            style={[styles.tab, range === r && { backgroundColor: accent }]}
            onPress={() => { setRange(r); if (r === 'custom') setShowCustom(true); }}
          >
            <Text style={[styles.tabText, range === r && { color: '#000' }]}>
              {r.charAt(0).toUpperCase() + r.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
          <Text style={styles.statLabel}>Total</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{logCount}</Text>
          <Text style={styles.statLabel}>Entries</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>₹{avg.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
          <Text style={styles.statLabel}>Avg/Entry</Text>
        </View>
      </View>

      {legacyBalance > 0 && (
        <View style={styles.legacyRow}>
          <Text style={styles.legacyLabel}>Legacy Balance</Text>
          <Text style={[styles.legacyValue, { color: accent }]}>
            ₹{legacyBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </Text>
        </View>
      )}

      <TouchableOpacity testID="share-analytics-btn" style={[styles.shareBtn, { borderColor: accent }]} onPress={handleShare}>
        <Text style={[styles.shareBtnText, { color: accent }]}>Share Analytics</Text>
      </TouchableOpacity>

      <Modal visible={showCustom} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Custom Range</Text>
            <TextInput
              testID="custom-start-input"
              style={styles.modalInput}
              placeholder="Start Date (YYYY-MM-DD)"
              placeholderTextColor={Colors.text.tertiary}
              value={customStart}
              onChangeText={setCustomStart}
            />
            <TextInput
              testID="custom-end-input"
              style={styles.modalInput}
              placeholder="End Date (YYYY-MM-DD)"
              placeholderTextColor={Colors.text.tertiary}
              value={customEnd}
              onChangeText={setCustomEnd}
            />
            <TouchableOpacity
              testID="apply-custom-range"
              style={[styles.applyBtn, { backgroundColor: accent }]}
              onPress={() => setShowCustom(false)}
            >
              <Text style={styles.applyBtnText}>Apply</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tab: {
    paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  tabText: { fontSize: 13, fontWeight: '600', color: Colors.text.secondary },
  statsRow: { flexDirection: 'row', gap: 12 },
  stat: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12, padding: 12, alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  statValue: { color: Colors.text.primary, fontSize: 18, fontWeight: '700' },
  statLabel: { color: Colors.text.secondary, fontSize: 11, marginTop: 2 },
  legacyRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  legacyLabel: { color: Colors.text.secondary, fontSize: 13 },
  legacyValue: { fontSize: 15, fontWeight: '700' },
  shareBtn: {
    borderWidth: 1.5, borderRadius: 10, paddingVertical: 10,
    alignItems: 'center',
  },
  shareBtnText: { fontWeight: '600', fontSize: 14 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalBox: {
    backgroundColor: '#121212', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 24, gap: 12,
  },
  modalTitle: { color: Colors.text.primary, fontSize: 17, fontWeight: '700', marginBottom: 4 },
  modalInput: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: '#fff',
    fontSize: 15, borderWidth: 1, borderColor: Colors.border.base,
  },
  applyBtn: { borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  applyBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
});
