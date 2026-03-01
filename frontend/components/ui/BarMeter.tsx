import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../../constants/Colors';

interface Props {
  balance: number;
  reserved: number;
  compact?: boolean;
}

export default function BarMeter({ balance, reserved, compact }: Props) {
  const total = balance + reserved;
  const MAX = 300;
  const availPct = (balance / MAX) * 100;
  const resPct = (reserved / MAX) * 100;

  return (
    <View style={styles.container} testID="bar-meter">
      <View style={styles.header}>
        <Text style={styles.label}>Bar Wallet</Text>
        <Text style={styles.count}>
          <Text style={styles.avail}>{balance}</Text>
          {reserved > 0 && <Text style={styles.res}> +{reserved}R</Text>}
          <Text style={styles.max}> / {MAX}</Text>
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fillAvail, { width: `${availPct}%` }]} />
        <View style={[styles.fillRes, { width: `${resPct}%` }]} />
      </View>
      {!compact && (
        <Text style={styles.hint}>
          {balance} available · {reserved} reserved · {MAX - total} capacity left
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: Colors.text.secondary, fontSize: 12, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 1 },
  count: { fontSize: 13 },
  avail: { color: Colors.bar.fill, fontWeight: '700' },
  res: { color: Colors.bar.reserve, fontWeight: '600' },
  max: { color: Colors.text.tertiary },
  track: {
    height: 6, borderRadius: 3, backgroundColor: Colors.bar.empty,
    flexDirection: 'row', overflow: 'hidden',
  },
  fillAvail: { height: '100%', backgroundColor: Colors.bar.fill, borderRadius: 3 },
  fillRes: { height: '100%', backgroundColor: Colors.bar.reserve },
  hint: { color: Colors.text.tertiary, fontSize: 11 },
});
