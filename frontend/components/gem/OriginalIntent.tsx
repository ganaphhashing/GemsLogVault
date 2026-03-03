import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../../constants/Colors';
import { Gem } from '../../services/database';
import { formatDateWith12h, formatTimestamp12h } from '../../utils/periodUtils';
import { ALARM_SOUNDS } from '../../constants/FrequencyTypes';

interface Props { gem: Gem; accent: string; }

const FREQ_LABELS: Record<string, string> = {
  daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly',
  day: 'Daily', week: 'Weekly', fortnight: 'Fortnightly', month: 'Monthly',
  quarter: 'Quarterly', 'half-year': 'Half-Yearly', year: 'Yearly', 'two-years': 'Every 2 Years',
};

function Row({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, { color: accent }]} numberOfLines={2}>{value || '—'}</Text>
    </View>
  );
}

export default function OriginalIntent({ gem, accent }: Props) {
  const alarmSoundName = ALARM_SOUNDS.find(s => s.id === (gem.alarm_sound_index || 1))?.name ?? 'Default';
  const alarmStatus = gem.is_alarm_on ? 'Enabled' : 'Off';
  const freqLabel = gem.is_frequency_on
    ? (FREQ_LABELS[gem.frequency_type || gem.frequency] ?? gem.frequency)
    : 'One-Time Event';

  return (
    <View style={styles.container} testID="original-intent">
      <Row label="Gem Name" value={gem.name} accent={accent} />
      <Row label="Planned Amount" value={`₹${gem.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} accent={accent} />
      <Row label="Frequency" value={freqLabel} accent={accent} />
      <Row label="Start Date" value={formatDateWith12h(gem.start_date, gem.start_time)} accent={accent} />
      <Row label="Alarm" value={`${alarmSoundName} · ${alarmStatus}`} accent={accent} />
      <Row label="Gem Index" value={`#${String(gem.gem_index).padStart(2, '0')}`} accent={accent} />
      <Row label="Created" value={formatTimestamp12h(gem.created_at)} accent={accent} />
      <Row label="Last Edited" value={gem.updated_at ? formatTimestamp12h(gem.updated_at) : '—'} accent={accent} />
      <Row label="Edit Count" value={String(gem.edit_count ?? 0)} accent={accent} />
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
  rowValue: { fontSize: 13, fontWeight: '600', textAlign: 'right', flex: 1.4 },
  notesBox: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10,
    padding: 12, marginTop: 8, borderWidth: 1, borderColor: Colors.border.subtle,
  },
  notesLabel: { color: Colors.text.secondary, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 },
  notesText: { color: Colors.text.primary, fontSize: 14, lineHeight: 20 },
});
