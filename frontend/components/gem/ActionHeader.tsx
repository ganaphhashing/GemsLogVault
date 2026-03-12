import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import HoldButton from '../ui/HoldButton';
import { useThemeColors } from '../../hooks/useThemeColors';
import { Gem } from '../../services/database';
import { stopGem, deleteGem } from '../../services/database';
import { cancelGemNotification } from '../../services/alarmService';
import { useApp } from '../../store/AppContext';

interface Props {
  gem: Gem;
  themeAccent: string;
  onRefresh: () => void;
}

export default function ActionHeader({ gem, themeAccent, onRefresh }: Props) {
  const router = useRouter();
  const colors = useThemeColors();
  const { t } = useTranslation();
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

  const handleStop = () => run(async () => {
    if (gem.gem_uuid) await cancelGemNotification(gem.gem_uuid);
    await stopGem(gem.id);
  });
  // Hold to Edit: navigate to edit screen (no auto-renew)
  const handleGoEdit = () => router.push(`/gem/new?gemId=${gem.id}&houseId=${gem.house_id}`);
  const handleDelete = () =>
    Alert.alert(t('ah.delete_title'), t('ah.delete_msg'), [
      { text: t('ah.cancel'), style: 'cancel' },
      { text: t('ah.delete'), style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          if (gem.gem_uuid) await cancelGemNotification(gem.gem_uuid);
          await deleteGem(gem.id);
          await refreshWallet();
          await refreshGems(gem.house_id);
        } finally { setBusy(false); }
        router.back();
      }},
    ]);

  if (busy) return <ActivityIndicator color={themeAccent} style={{ padding: 20 }} />;

  const warnColor = colors.status.warning;
  const errColor = colors.status.error;

  return (
    <View style={styles.container} testID="gem-action-header">
      {gem.status === 'active' && (
        <View style={styles.row}>
          <TouchableOpacity
            testID="edit-gem-btn"
            style={[styles.ghostBtn, { borderColor: themeAccent }]}
            onPress={() => router.push(`/gem/new?gemId=${gem.id}&houseId=${gem.house_id}`)}
          >
            <Text style={[styles.ghostBtnText, { color: themeAccent }]}>{t('ah.edit')}</Text>
          </TouchableOpacity>
          <HoldButton testID="stop-gem-btn" label={t('ah.hold_stop')} color={warnColor} onHoldComplete={handleStop} />
          <HoldButton testID="delete-gem-btn" label={t('ah.hold_delete')} color={errColor} onHoldComplete={handleDelete} />
        </View>
      )}

      {gem.status === 'stopped' && (
        <View style={styles.row}>
          <HoldButton testID="renew-gem-btn" label={t('ah.hold_edit')} color={themeAccent} onHoldComplete={handleGoEdit} />
          <HoldButton testID="delete-gem-btn" label={t('ah.hold_delete')} color={errColor} onHoldComplete={handleDelete} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: 12 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'stretch' },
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
