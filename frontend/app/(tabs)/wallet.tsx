import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from 'expo-router';
import { useApp } from '../../store/AppContext';
import BarMeter from '../../components/ui/BarMeter';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getAllPurchaseBlocks } from '../../services/database';
import type { BarPurchase } from '../../services/database.native';

export default function WalletScreen() {
  const colors = useThemeColors();
  const { wallet, purchaseBars } = useApp();
  const { t } = useTranslation();
  const total = wallet.balance + wallet.reserved;
  const [blocks, setBlocks] = useState<BarPurchase[]>([]);

  useFocusEffect(useCallback(() => {
    getAllPurchaseBlocks()
      .then(all => setBlocks(all.filter(b => b.remaining_bars > 0 && b.expiry_date > Date.now())))
      .catch(() => {});
  }, []));

  const handlePurchase = async (amount: 100 | 200) => {
    const result = await purchaseBars(amount);
    // Refresh blocks after purchase
    getAllPurchaseBlocks()
      .then(all => setBlocks(all.filter(b => b.remaining_bars > 0 && b.expiry_date > Date.now())))
      .catch(() => {});
    Alert.alert(result.success ? t('wp.bars_added') : t('wp.cannot_purchase'), result.message);
  };

  const can100 = total + 100 <= 300;
  const can200 = total + 200 <= 300;

  const fmtDate = (ms: number) =>
    new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text.primary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.title')}</Text>
        <Text style={[styles.subtitle, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.subtitle')}</Text>

        {/* FPFC Top Disclaimer */}
        <View style={[styles.disclaimer, { backgroundColor: '#f0f9ff', borderColor: '#0ea5e9' }]}>
          <Text style={[styles.disclaimerText, { color: '#0c4a6e' }]}>{t('wp.fpfc_disclaimer')}</Text>
        </View>

        {/* Balance Card */}
        <View style={[styles.balanceCard, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]} testID="wallet-balance-card">
          <Text style={[styles.balanceLabel, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.available')}</Text>
          <Text style={[styles.balanceNum, { color: colors.bar.fill }]} adjustsFontSizeToFit numberOfLines={1}>{wallet.balance}</Text>
          {wallet.reserved > 0 && (
            <Text style={[styles.reservedNote, { color: colors.bar.reserve }]} adjustsFontSizeToFit numberOfLines={1}>{wallet.reserved} {t('wp.reserved')}</Text>
          )}
          <View style={styles.meterWrap}>
            <BarMeter balance={wallet.balance} reserved={wallet.reserved} />
          </View>
        </View>

        {/* Economy Rules */}
        <View style={[styles.rulesCard, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.rulesTitle, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.economy')}</Text>
          {[
            [t('wp.gem_create'), t('wp.bar_cost')],
            [t('wp.edit_gem'), t('wp.bar_cost')],
            [t('wp.max_cap'), t('wp.max_bars')],
          ].map(([action, cost]) => (
            <View key={action} style={[styles.ruleRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.ruleAction, { color: colors.text.primary }]} adjustsFontSizeToFit numberOfLines={1}>{action}</Text>
              <Text style={[styles.ruleCost, { color: colors.bar.fill }]} adjustsFontSizeToFit numberOfLines={1}>{cost}</Text>
            </View>
          ))}
        </View>

        {/* Purchase Buttons */}
        <Text style={[styles.purchaseTitle, { color: colors.text.secondary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.add_bars')}</Text>
        <TouchableOpacity
          testID="purchase-100-btn"
          style={[styles.purchaseBtn, { backgroundColor: colors.bg.tertiary, borderColor: can100 ? colors.bar.fill : colors.border.subtle }, !can100 && styles.purchaseBtnDisabled]}
          onPress={() => can100 && handlePurchase(100)}
          disabled={!can100}
        >
          <Text style={[styles.purchaseBtnLabel, { color: can100 ? colors.bar.fill : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.add_100')}</Text>
          <Text style={[styles.purchaseBtnSub, { color: can100 ? colors.text.secondary : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>
            {can100 ? t('wp.after_total', { n: total + 100 }) : t('wp.exceed')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="purchase-200-btn"
          style={[styles.purchaseBtn, { backgroundColor: colors.bg.tertiary, borderColor: can200 ? '#a855f7' : colors.border.subtle }, !can200 && styles.purchaseBtnDisabled]}
          onPress={() => can200 && handlePurchase(200)}
          disabled={!can200}
        >
          <Text style={[styles.purchaseBtnLabel, { color: can200 ? '#a855f7' : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>{t('wp.add_200')}</Text>
          <Text style={[styles.purchaseBtnSub, { color: can200 ? colors.text.secondary : colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={1}>
            {can200 ? t('wp.after_total', { n: total + 200 }) : t('wp.exceed')}
          </Text>
        </TouchableOpacity>

        <Text style={[styles.notice, { color: colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={2}>
          {t('wp.notice')}
        </Text>

        {/* Non-refundable Disclaimer */}
        <View style={[styles.disclaimerCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.disclaimerText, { color: colors.text.tertiary }]} adjustsFontSizeToFit numberOfLines={3}>
            {t('wp.disclaimer')}
          </Text>
        </View>

        {/* Active Purchase Blocks (FPFC Ledger Statement) */}
        <View style={[styles.blocksSection, { borderColor: colors.border.subtle }]}>
          <Text style={[styles.blocksTitle, { color: colors.text.secondary }]}>{t('wp.active_blocks_title')}</Text>
          {blocks.length === 0 ? (
            <Text style={[styles.blocksEmpty, { color: colors.text.secondary }]}>{t('wp.no_active_blocks')}</Text>
          ) : blocks.map((block, idx) => (
            <View key={block.purchase_id} style={[styles.blockRow, { borderColor: colors.border.subtle, borderLeftColor: idx === 0 ? colors.bar.fill : colors.border.subtle }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.blockRowLabel, { color: colors.text.secondary }]}>
                  {t('wp.block_purchased_label')}: <Text style={{ color: colors.text.primary }}>{fmtDate(block.purchase_timestamp)}</Text>
                </Text>
                <Text style={[styles.blockRowLabel, { color: colors.text.secondary }]}>
                  {t('wp.block_expires_label')}: <Text style={{ color: colors.text.primary }}>{fmtDate(block.expiry_date)}</Text>
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={[styles.blockRemaining, { color: colors.bar.fill }]}>{block.remaining_bars}</Text>
                <Text style={[styles.blockRemainingLabel, { color: colors.text.secondary }]}>{t('wp.block_remaining_label')}</Text>
                {idx === 0 && (
                  <View style={[styles.nextBadge, { backgroundColor: colors.bar.fill }]}>
                    <Text style={styles.nextBadgeText}>{t('wp.block_next_label')}</Text>
                  </View>
                )}
              </View>
            </View>
          ))}
        </View>

        {/* Bottom Tamper Warning */}
        <View style={[styles.disclaimer, { backgroundColor: '#fef2f2', borderColor: '#dc2626' }]}>
          <Text style={[styles.disclaimerText, { color: '#7f1d1d', fontWeight: '700' }]}>{t('wp.tamper_warning')}</Text>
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
  disclaimer: { borderRadius: 10, borderWidth: 1.5, padding: 12 },
  disclaimerCard: {
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    width: '100%',
  },
  disclaimerText: {
    fontSize: 11, textAlign: 'center', lineHeight: 16, fontStyle: 'italic',
  },
  // Block ledger statement styles
  blocksSection: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 10 },
  blocksTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  blocksEmpty: { fontSize: 13, fontStyle: 'italic', textAlign: 'center', paddingVertical: 8 },
  blockRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 12, borderRadius: 10, borderWidth: 1, borderLeftWidth: 3, gap: 8,
  },
  blockRowLabel: { fontSize: 12, lineHeight: 18 },
  blockRemaining: { fontSize: 22, fontWeight: '900' },
  blockRemainingLabel: { fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.8 },
  nextBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  nextBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
});
