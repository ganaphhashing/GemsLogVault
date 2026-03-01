import React from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useApp } from '../../store/AppContext';
import BarMeter from '../../components/ui/BarMeter';
import { Colors } from '../../constants/Colors';

export default function WalletScreen() {
  const { wallet, purchaseBars } = useApp();
  const total = wallet.balance + wallet.reserved;

  const handlePurchase = async (amount: 100 | 200) => {
    const result = await purchaseBars(amount);
    Alert.alert(result.success ? '✓ Bars Added' : 'Cannot Purchase', result.message);
  };

  const can100 = total + 100 <= 300;
  const can200 = total + 200 <= 300;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Bar Wallet</Text>
        <Text style={styles.subtitle}>Your local economy for Gem operations</Text>

        {/* Balance Card */}
        <View style={styles.balanceCard} testID="wallet-balance-card">
          <Text style={styles.balanceLabel}>Available Bars</Text>
          <Text style={styles.balanceNum}>{wallet.balance}</Text>
          {wallet.reserved > 0 && (
            <Text style={styles.reservedNote}>{wallet.reserved} bars reserved for active drafts</Text>
          )}
          <View style={styles.meterWrap}>
            <BarMeter balance={wallet.balance} reserved={wallet.reserved} />
          </View>
        </View>

        {/* Economy Rules */}
        <View style={styles.rulesCard}>
          <Text style={styles.rulesTitle}>Bar Economy</Text>
          {[
            ['Draft Start', '1 Bar Reserved'],
            ['Draft Cancel', '1 Bar Returned'],
            ['Draft Commit', '1 Bar Consumed'],
            ['Edit Gem', '1 Bar Consumed'],
            ['Renew Gem', '1 Bar Consumed'],
            ['Max Capacity', '300 Bars'],
          ].map(([action, cost]) => (
            <View key={action} style={styles.ruleRow}>
              <Text style={styles.ruleAction}>{action}</Text>
              <Text style={styles.ruleCost}>{cost}</Text>
            </View>
          ))}
        </View>

        {/* Purchase Buttons */}
        <Text style={styles.purchaseTitle}>Add More Bars</Text>
        <TouchableOpacity
          testID="purchase-100-btn"
          style={[styles.purchaseBtn, !can100 && styles.purchaseBtnDisabled]}
          onPress={() => can100 && handlePurchase(100)}
          disabled={!can100}
        >
          <Text style={[styles.purchaseBtnLabel, !can100 && styles.purchaseBtnLabelDisabled]}>+ 100 Bars</Text>
          <Text style={[styles.purchaseBtnSub, !can100 && styles.purchaseBtnLabelDisabled]}>
            {can100 ? `After: ${total + 100}/300` : 'Would exceed 300 limit'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="purchase-200-btn"
          style={[styles.purchaseBtn, styles.purchaseBtn200, !can200 && styles.purchaseBtnDisabled]}
          onPress={() => can200 && handlePurchase(200)}
          disabled={!can200}
        >
          <Text style={[styles.purchaseBtnLabel, !can200 && styles.purchaseBtnLabelDisabled]}>+ 200 Bars</Text>
          <Text style={[styles.purchaseBtnSub, !can200 && styles.purchaseBtnLabelDisabled]}>
            {can200 ? `After: ${total + 200}/300` : 'Would exceed 300 limit'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.notice}>
          This is a local wallet. Bars are stored on-device only and never synced to the cloud.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg.primary },
  scroll: { padding: 20, gap: 16, paddingBottom: 40 },
  title: { color: Colors.text.primary, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: Colors.text.secondary, fontSize: 14, marginTop: -8 },
  balanceCard: {
    backgroundColor: Colors.bg.tertiary, borderRadius: 20, padding: 24,
    borderWidth: 1, borderColor: Colors.border.subtle, gap: 6,
  },
  balanceLabel: { color: Colors.text.secondary, fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 },
  balanceNum: { color: Colors.bar.fill, fontSize: 56, fontWeight: '900', lineHeight: 60 },
  reservedNote: { color: Colors.bar.reserve, fontSize: 12 },
  meterWrap: { marginTop: 8 },
  rulesCard: {
    backgroundColor: Colors.bg.tertiary, borderRadius: 16, padding: 20,
    borderWidth: 1, borderColor: Colors.border.subtle, gap: 4,
  },
  rulesTitle: { color: Colors.text.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  ruleRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border.subtle },
  ruleAction: { color: Colors.text.primary, fontSize: 13 },
  ruleCost: { color: Colors.bar.fill, fontSize: 13, fontWeight: '600' },
  purchaseTitle: { color: Colors.text.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },
  purchaseBtn: {
    backgroundColor: Colors.bg.tertiary, borderRadius: 16, padding: 20,
    borderWidth: 1.5, borderColor: Colors.bar.fill, alignItems: 'center', gap: 4,
  },
  purchaseBtn200: { borderColor: '#a855f7' },
  purchaseBtnDisabled: { borderColor: Colors.border.subtle, opacity: 0.5 },
  purchaseBtnLabel: { color: Colors.bar.fill, fontSize: 20, fontWeight: '800' },
  purchaseBtnLabelDisabled: { color: Colors.text.tertiary },
  purchaseBtnSub: { color: Colors.text.secondary, fontSize: 12 },
  notice: { color: Colors.text.tertiary, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
