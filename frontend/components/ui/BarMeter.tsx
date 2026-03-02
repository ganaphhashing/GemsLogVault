import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useThemeColors } from '../../hooks/useThemeColors';

interface Props {
  balance: number;
  reserved: number;
  compact?: boolean;
}

export default function BarMeter({ balance, reserved, compact }: Props) {
  const colors = useThemeColors();
  const total = balance + reserved;
  const MAX = 300;
  const availPct = (balance / MAX) * 100;
  const resPct = (reserved / MAX) * 100;

  return (
    <View style={styles.container} testID="bar-meter">
      <View style={styles.header}>
        <Text style={[styles.label, { color: colors.text.secondary }]}>Bar Wallet</Text>
        <Text style={styles.count}>
          <Text style={[styles.avail, { color: colors.bar.fill }]}>{balance}</Text>
          {reserved > 0 && <Text style={[styles.res, { color: colors.bar.reserve }]}> +{reserved}R</Text>}
          <Text style={[styles.max, { color: colors.text.tertiary }]}> / {MAX}</Text>
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.bar.empty }]}>
        <View style={[styles.fillAvail, { width: `${availPct}%`, backgroundColor: colors.bar.fill }]} />
        <View style={[styles.fillRes, { width: `${resPct}%`, backgroundColor: colors.bar.reserve }]} />
      </View>
      {!compact && (
        <Text style={[styles.hint, { color: colors.text.tertiary }]}>
          {balance} available · {reserved} reserved · {MAX - total} capacity left
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 12, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 1 },
  count: { fontSize: 13 },
  avail: { fontWeight: '700' },
  res: { fontWeight: '600' },
  max: {},
  track: {
    height: 6, borderRadius: 3,
    flexDirection: 'row', overflow: 'hidden',
  },
  fillAvail: { height: '100%', borderRadius: 3 },
  fillRes: { height: '100%' },
  hint: { fontSize: 11 },
});
