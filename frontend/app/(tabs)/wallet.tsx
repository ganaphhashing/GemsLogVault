import React from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../store/AppContext';
import BarMeter from '../../components/ui/BarMeter';
import { useThemeColors } from '../../hooks/useThemeColors';

export default function WalletScreen() {
  const colors = useThemeColors();
  const { wallet, purchaseBars } = useApp();
  const total = wallet.balance + wallet.reserved;

  const handlePurchase = async (amount: 100 | 200) => {
    const result = await purchaseBars(amount);
    Alert.alert(result.success ? '✓ Bars Added' : 'Cannot Purchase', result.message);
  };

  const can100 = total + 100 <= 300;
  const can200 = total + 200 <= 300;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text.primary }]} adjustsFontSizeToFit numberOfLines={1}>Bar Wallet</Text>
        <Text style={[styles.subtitle, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>Your local economy for Gem operations</Text>

        {/* Balance Card */}
        <View style={[styles.balanceCard, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="wallet-balance-card">
          <Text style={[styles.balanceLabel, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>Available Bars</Text>
          <Text style={[styles.balanceNum, { color: colors.bar.fill }]} adjustsFontSizeToFit numberOfLines={1}>{wallet.balance}</Text>
          {wallet.reserved > 0 && (
            <Text style={[styles.reservedNote, { color: colors.bar.reserve }]} adjustsFontSizeToFit numberOfLines={1}>{wallet.reserved} bars reserved for active drafts</Text>
          )}
          <View style={styles.meterWrap}>
            <BarMeter balance={wallet.balance} reserved={wallet.reserved} />
          </View>
        </View>

        {/* Economy Rules */}
        <View style={[styles.rulesCard, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.rulesTitle, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>Bar Economy</Text>
          {[
            ['Gem Create', '1 Bar Consumed'],
            ['Edit Gem', '1 Bar Consumed'],
            ['Max Capacity', '300 Bars'],
          ].map(([action, cost]) => (
            <View key={action} style={[styles.ruleRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.ruleAction, { color: colors.text.primary }]} adjustsFontSizeToFit numberOfLines={1}>{action}</Text>
              <Text style={[styles.ruleCost, { color: colors.bar.fill }]} adjustsFontSizeToFit numberOfLines={1}>{cost}</Text>
            </View>
          ))}
        </View>

        {/* Purchase Buttons */}
        <Text style={[styles.purchaseTitle, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>Add More Bars</Text>
        <TouchableOpacity
          testID="purchase-100-btn"
          style={[styles.purchaseBtn, { backgroundColor: colors.bg.tertiary, borderColor: can100 ? colors.bar.fill : colors.border.subtle }, !can100 && styles.purchaseBtnDisabled]}
          onPress={() => can100 && handlePurchase(100)}
          disabled={!can100}
        >
          <Text style={[styles.purchaseBtnLabel, { color: can100 ? colors.bar.fill : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>+ 100 Bars</Text>
          <Text style={[styles.purchaseBtnSub, { color: can100 ? colors.text.secondary : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>
            {can100 ? `After: ${total + 100}/300` : 'Would exceed 300 limit'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="purchase-200-btn"
          style={[styles.purchaseBtn, { backgroundColor: colors.bg.tertiary, borderColor: can200 ? '#a855f7' : colors.border.subtle }, !can200 && styles.purchaseBtnDisabled]}
          onPress={() => can200 && handlePurchase(200)}
          disabled={!can200}
        >
          <Text style={[styles.purchaseBtnLabel, { color: can200 ? '#a855f7' : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>+ 200 Bars</Text>
          <Text style={[styles.purchaseBtnSub, { color: can200 ? colors.text.secondary : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>
            {can200 ? `After: ${total + 200}/300` : 'Would exceed 300 limit'}
          </Text>
        </TouchableOpacity>

        <Text style={[styles.notice, { color: colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={2}>
          This is a local wallet. Bars are stored on-device only and never synced to the cloud.
        </Text>

        {/* Non-refundable Disclaimer */}
        <View style={[styles.disclaimerCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.disclaimerText, { color: colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={3}>
            Note: All Bar purchases are final and non-refundable due to the local-only nature of the vault storage.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: 20, gap: 16, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 14, marginTop: -8 },
  balanceCard: {
    borderRadius: 20, padding: 24,
    borderWidth: 1, gap: 6,
    width: '100%',
  },
  balanceLabel: { fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 },
  balanceNum: { fontSize: 56, fontWeight: '900', lineHeight: 60 },
  reservedNote: { fontSize: 12 },
  meterWrap: { marginTop: 8, width: '100%' },
  rulesCard: {
    borderRadius: 16, padding: 20,
    borderWidth: 1, gap: 4,
    width: '100%',
  },
  rulesTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  ruleRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, width: '100%' },
  ruleAction: { fontSize: 13, flex: 1 },
  ruleCost: { fontSize: 13, fontWeight: '600' },
  purchaseTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },
  purchaseBtn: {
    borderRadius: 16, padding: 20,
    borderWidth: 1.5, alignItems: 'center', gap: 4,
    width: '100%',
  },
  purchaseBtnDisabled: { opacity: 0.5 },
  purchaseBtnLabel: { fontSize: 20, fontWeight: '800' },
  purchaseBtnSub: { fontSize: 12 },
  notice: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
  disclaimerCard: {
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    width: '100%',
  },
  disclaimerText: {
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    fontStyle: 'italic',
  },
});
