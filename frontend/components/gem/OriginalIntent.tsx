import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../../constants/Colors';
import { Gem } from '../../services/database';

interface Props { gem: Gem; accent: string; }

const FREQ_LABELS: Record<string, string> = {
  daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly',
};

function Row({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, { color: accent }]}>{value || '—'}</Text>
    </View>
  );
}

export default function OriginalIntent({ gem, accent }: Props) {
  return (
    <View style={styles.container} testID="original-intent">
      <Row label="Gem Name" value={gem.name} accent={accent} />
      <Row label="Planned Amount" value={`₹${gem.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} accent={accent} />
      <Row label="Frequency" value={FREQ_LABELS[gem.frequency] ?? gem.frequency} accent={accent} />
      <Row label="Start Date" value={gem.start_date || '—'} accent={accent} />
      <Row label="Gem Index" value={`#${String(gem.gem_index).padStart(2, '0')}`} accent={accent} />
      <Row label="Created" value={new Date(gem.created_at).toLocaleDateString('en-IN')} accent={accent} />
      {gem.committed_at && (
        <Row label="Activated" value={new Date(gem.committed_at).toLocaleDateString('en-IN')} accent={accent} />
      )}
      {gem.description ? (
        <View style={styles.notesBox}>
          <Text style={styles.notesLabel}>Description</Text>
          <Text style={styles.notesText}>{gem.description}</Text>
        </View>
      ) : null}
      {gem.notes ? (
        <View style={styles.notesBox}>
          <Text style={styles.notesLabel}>Notes</Text>
          <Text style={styles.notesText}>{gem.notes}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 2 },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border.subtle,
  },
  rowLabel: { color: Colors.text.secondary, fontSize: 13, flex: 1 },
  rowValue: { fontSize: 13, fontWeight: '600', textAlign: 'right', flex: 1 },
  notesBox: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 10,
    padding: 12, marginTop: 8, borderWidth: 1, borderColor: Colors.border.subtle,
  },
  notesLabel: { color: Colors.text.tertiary, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 },
  notesText: { color: Colors.text.primary, fontSize: 14, lineHeight: 20 },
});
