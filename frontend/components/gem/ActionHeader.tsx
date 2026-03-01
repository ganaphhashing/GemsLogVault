import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import HoldButton from '../ui/HoldButton';
import { Colors } from '../../constants/Colors';
import { Gem } from '../../services/database';
import { commitDraftGem, cancelDraftGem, stopGem, renewGem, deleteGem } from '../../services/database';
import { useApp } from '../../store/AppContext';

interface Props {
  gem: Gem;
  themeAccent: string;
  onRefresh: () => void;
}

export default function ActionHeader({ gem, themeAccent, onRefresh }: Props) {
  const router = useRouter();
  const { refreshWallet, refreshGems } = useApp();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (fn: () => Promise<any>) => {
    setBusy(true);
    try {
      await fn();
      onRefresh();
      await refreshWallet();
      await refreshGems(gem.house_id);
    } finally { setBusy(false); }
  }, [onRefresh, refreshWallet, refreshGems, gem.house_id]);

  const handleCommit = () => run(async () => {
    await commitDraftGem(gem.id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  });

  const handleCancelDraft = () =>
    Alert.alert('Cancel Draft', 'Release this draft? The reserved Bar will be returned.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel Draft', style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          await cancelDraftGem(gem.id);
          await refreshWallet();
          await refreshGems(gem.house_id);
        } finally { setBusy(false); }
        router.back();
      }},
    ]);

  const handleStop = () => run(() => stopGem(gem.id));
  const handleRenew = async () => {
    const result = await renewGem(gem.id);
    if (!result.success) Alert.alert('Not Enough Bars', result.error);
    else onRefresh();
  };
  const handleDelete = () =>
    Alert.alert('Delete Gem', 'This action is irreversible. All logs will be lost.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          await deleteGem(gem.id);
          await refreshWallet();
          await refreshGems(gem.house_id);
        } finally { setBusy(false); }
        router.back();
      }},
    ]);

  if (busy) return <ActivityIndicator color={themeAccent} style={{ padding: 20 }} />;

  return (
    <View style={styles.container} testID="gem-action-header">
      {gem.status === 'draft' && (
        <View style={styles.row}>
          <TouchableOpacity
            testID="commit-gem-btn"
            style={[styles.primaryBtn, { backgroundColor: themeAccent }]}
            onPress={handleCommit}
          >
            <Text style={styles.primaryBtnText}>Commit Gem</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="cancel-draft-btn" style={styles.ghostBtn} onPress={handleCancelDraft}>
            <Text style={[styles.ghostBtnText, { color: Colors.status.error }]}>Cancel Draft</Text>
          </TouchableOpacity>
        </View>
      )}

      {gem.status === 'active' && (
        <View style={styles.row}>
          <TouchableOpacity
            testID="edit-gem-btn"
            style={[styles.ghostBtn, { borderColor: themeAccent }]}
            onPress={() => router.push(`/gem/new?gemId=${gem.id}&houseId=${gem.house_id}`)}
          >
            <Text style={[styles.ghostBtnText, { color: themeAccent }]}>Edit</Text>
          </TouchableOpacity>
          <HoldButton testID="stop-gem-btn" label="Hold to Stop" color={Colors.status.warning} onActivate={handleStop} />
          <HoldButton testID="delete-gem-btn" label="Hold to Delete" color={Colors.status.error} onActivate={handleDelete} />
        </View>
      )}

      {gem.status === 'stopped' && (
        <View style={styles.row}>
          <HoldButton testID="renew-gem-btn" label="Hold to Renew" color={themeAccent} onActivate={handleRenew} />
          <HoldButton testID="delete-gem-btn" label="Hold to Delete" color={Colors.status.error} onActivate={handleDelete} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: 12 },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  primaryBtn: {
    paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10, alignItems: 'center',
  },
  primaryBtnText: { color: '#000', fontWeight: '700', fontSize: 14 },
  ghostBtn: {
    paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center',
  },
  ghostBtnText: { fontSize: 13, fontWeight: '600' },
});
