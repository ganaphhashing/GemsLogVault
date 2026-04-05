/**
 * SecurityAuditScreen — Block-Based Wallet Ledger Audit
 * Activated from the hidden debug menu (5 taps on Version in Settings).
 *
 * Features:
 *  • Lists ALL bar_purchases blocks (including zeroed ones)
 *  • Shows live HMAC signature status (PASS/FAIL) per block
 *  • Badges the oldest non-expired block as "Next in Line" (FPFC)
 *  • "Simulate Tamper" button on any active block to test detection
 *  • "Run Verification" re-runs full ledger integrity check
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Modal, Alert, ActivityIndicator,
} from 'react-native';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getAllPurchaseBlocks, verifyLedgerIntegrity, debugTamperBlock } from '../../services/database';
import type { BarPurchase } from '../../services/database.native';

interface Props { visible: boolean; onClose: () => void; }

export function SecurityAuditScreen({ visible, onClose }: Props) {
  const colors = useThemeColors();
  const [blocks, setBlocks] = useState<BarPurchase[]>([]);
  const [loading, setLoading] = useState(false);
  const [violations, setViolations] = useState<number[]>([]);
  const [lastChecked, setLastChecked] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const all = await getAllPurchaseBlocks();
      setBlocks(all);
    } finally {
      setLoading(false);
    }
  }, []);

  // Re-run full HMAC verification across all blocks
  const runVerification = useCallback(async () => {
    setLoading(true);
    try {
      const { violations: v } = await verifyLedgerIntegrity();
      setViolations(v);
      const all = await getAllPurchaseBlocks();
      setBlocks(all);
      setLastChecked(new Date().toLocaleTimeString());
      if (v.length === 0) {
        Alert.alert('[AUDIT] All Signatures Valid', `${all.filter(b => b.remaining_bars > 0).length} active block(s) passed HMAC verification.`);
      } else {
        Alert.alert('[AUDIT] Tampering Detected!', `${v.length} block(s) had signature mismatches and have been zeroed out.\n\nBlock IDs: ${v.join(', ')}`);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const handleTamper = useCallback(async (purchaseId: number, remaining: number) => {
    if (remaining <= 0) {
      Alert.alert('Block already empty', 'Cannot tamper an empty block.');
      return;
    }
    Alert.alert(
      '[DEBUG] Simulate Tamper',
      `This will subtract 1 bar from block #${purchaseId} WITHOUT updating its HMAC signature.\n\nRun Verification afterward to confirm the app detects the mismatch and zeroes the block.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Tamper Block',
          style: 'destructive',
          onPress: async () => {
            await debugTamperBlock(purchaseId);
            await load();
            Alert.alert('Block tampered', `Block #${purchaseId} has been modified without updating its signature.\n\nTap "Run Verification" to see the tamper detection in action.`);
          },
        },
      ]
    );
  }, [load]);

  // Identify "Next in Line" block (FPFC: oldest non-expired with remaining > 0)
  const now = Date.now();
  const nextInLine = blocks.find(b => b.remaining_bars > 0 && b.expiry_date > now);

  const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.root, { backgroundColor: colors.bg.primary }]}>
        {/* Header */}
        <View style={[s.header, { borderBottomColor: colors.border.subtle }]}>
          <Text style={[s.title, { color: colors.text.primary }]}>[DEV] Security Audit</Text>
          <Text style={[s.sub, { color: colors.text.secondary }]}>
            Block-Based Wallet Ledger — HMAC Integrity Monitor
          </Text>
          {lastChecked ? (
            <Text style={[s.badge, { color: colors.text.muted ?? colors.text.secondary }]}>
              Last verified: {lastChecked}
            </Text>
          ) : null}
        </View>

        {/* Actions */}
        <View style={s.actions}>
          <TouchableOpacity
            testID="audit-run-verification-btn"
            style={[s.actionBtn, { backgroundColor: colors.bar.fill }]}
            onPress={async () => { await load(); await runVerification(); }}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={s.actionBtnText}>Run Verification</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            testID="audit-refresh-btn"
            style={[s.actionBtn, { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border.subtle }]}
            onPress={load}
          >
            <Text style={[s.actionBtnText, { color: colors.text.primary }]}>Refresh Blocks</Text>
          </TouchableOpacity>
        </View>

        {/* Block List */}
        <ScrollView style={s.list} contentContainerStyle={{ paddingBottom: 40 }}>
          {blocks.length === 0 && !loading ? (
            <Text style={[s.empty, { color: colors.text.secondary }]}>
              No blocks found. Tap "Refresh Blocks" to load.
            </Text>
          ) : null}

          {blocks.map((block) => {
            const isNextInLine = nextInLine?.purchase_id === block.purchase_id;
            const isExpired = block.expiry_date <= now;
            const isViolation = violations.includes(block.purchase_id);

            // Determine signature status display
            // A block shown here is the last-loaded state. After verification, zeroed = violation detected.
            let sigStatus: 'PASS' | 'FAIL' | 'UNKNOWN' = 'UNKNOWN';
            if (violations.length > 0 || lastChecked) {
              sigStatus = isViolation ? 'FAIL' : 'PASS';
            }

            return (
              <View
                key={block.purchase_id}
                testID={`audit-block-${block.purchase_id}`}
                style={[
                  s.card,
                  {
                    backgroundColor: colors.bg.card,
                    borderColor: isViolation ? '#dc2626' : isNextInLine ? colors.bar.fill : colors.border.subtle,
                    borderWidth: isNextInLine || isViolation ? 2 : 1,
                    opacity: block.remaining_bars === 0 ? 0.55 : 1,
                  },
                ]}
              >
                {/* Top row: ID + badges */}
                <View style={s.cardRow}>
                  <Text style={[s.blockId, { color: colors.text.primary }]}>Block #{block.purchase_id}</Text>
                  <View style={s.badges}>
                    {isNextInLine && (
                      <View style={[s.badgePill, { backgroundColor: colors.bar.fill }]}>
                        <Text style={s.badgeText}>NEXT IN LINE</Text>
                      </View>
                    )}
                    {isExpired && (
                      <View style={[s.badgePill, { backgroundColor: '#92400e' }]}>
                        <Text style={s.badgeText}>EXPIRED</Text>
                      </View>
                    )}
                    {sigStatus !== 'UNKNOWN' && (
                      <View style={[s.badgePill, { backgroundColor: sigStatus === 'PASS' ? '#16a34a' : '#dc2626' }]}>
                        <Text style={s.badgeText}>SIG: {sigStatus}</Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Block details */}
                <View style={s.details}>
                  <Text style={[s.detail, { color: colors.text.secondary }]}>
                    Purchased: <Text style={{ color: colors.text.primary }}>{fmtDate(block.purchase_timestamp)}</Text>
                  </Text>
                  <Text style={[s.detail, { color: colors.text.secondary }]}>
                    Expires: <Text style={{ color: isExpired ? '#dc2626' : colors.text.primary }}>{fmtDate(block.expiry_date)}</Text>
                  </Text>
                  <Text style={[s.detail, { color: colors.text.secondary }]}>
                    Block Size: <Text style={{ color: colors.text.primary }}>{block.block_size}</Text>
                    {'  '}Remaining: <Text style={{ color: block.remaining_bars > 0 ? '#16a34a' : '#dc2626', fontWeight: '800' }}>{block.remaining_bars}</Text>
                  </Text>
                  <Text style={[s.detail, { color: colors.text.secondary, fontFamily: 'monospace', fontSize: 10 }]} numberOfLines={1}>
                    HMAC: {block.integrity_hash.substring(0, 32)}…
                  </Text>
                </View>

                {/* Tamper button for active blocks */}
                {block.remaining_bars > 0 && !isExpired && (
                  <TouchableOpacity
                    testID={`audit-tamper-block-${block.purchase_id}`}
                    style={[s.tamperBtn, { borderColor: '#dc2626' }]}
                    onPress={() => handleTamper(block.purchase_id, block.remaining_bars)}
                  >
                    <Text style={{ color: '#dc2626', fontWeight: '700', fontSize: 12 }}>
                      Simulate Tamper
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </ScrollView>

        {/* Close */}
        <TouchableOpacity
          testID="audit-close-btn"
          style={[s.closeBtn, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}
          onPress={onClose}
        >
          <Text style={{ color: colors.text.primary, fontWeight: '700' }}>Close Audit</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 20, paddingTop: 56, borderBottomWidth: 1, gap: 4 },
  title: { fontSize: 18, fontWeight: '900', letterSpacing: 0.3, fontFamily: 'monospace' },
  sub: { fontSize: 12 },
  badge: { fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, padding: 14 },
  actionBtn: { flex: 1, padding: 12, borderRadius: 10, alignItems: 'center' },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  list: { flex: 1, paddingHorizontal: 14 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
  card: { borderRadius: 12, padding: 14, marginBottom: 12, gap: 8 },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  blockId: { fontSize: 14, fontWeight: '800' },
  badges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' },
  badgePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  details: { gap: 4 },
  detail: { fontSize: 12 },
  tamperBtn: {
    borderWidth: 1, borderRadius: 8, paddingVertical: 6, alignItems: 'center', marginTop: 4,
  },
  closeBtn: {
    margin: 14, padding: 16, borderRadius: 12, alignItems: 'center',
    borderWidth: 1, marginBottom: 36,
  },
});
