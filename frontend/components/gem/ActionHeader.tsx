import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Animated, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useApp } from '../../store/AppContext';
import { Gem, getGems, getSmallestGemIndex } from '../../services/database';
import type { FrequencyType } from '../../constants/FrequencyTypes';

interface Props { gem: Gem; onRefresh?: () => Promise<void>; }

/** Reusable hold-to-confirm button */
function HoldButton({
  label, holdDuration = 1200, onConfirm, style, textStyle, testID, fillColor,
}: {
  label: string; holdDuration?: number; onConfirm: () => void;
  style?: object; textStyle?: object; testID?: string; fillColor?: string;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const anim = useRef<Animated.CompositeAnimation | null>(null);

  const resolvedFill = fillColor ?? 'rgba(255,255,255,0.22)';

  const start = () => {
    Animated.spring(scale, { toValue: 1.04, useNativeDriver: true, speed: 80, bounciness: 6 }).start();
    anim.current = Animated.timing(progress, { toValue: 1, duration: holdDuration, useNativeDriver: false });
    anim.current.start(({ finished }) => {
      if (finished) {
        scale.setValue(1);
        progress.setValue(0);
        onConfirm();
      }
    });
  };

  const cancel = () => {
    anim.current?.stop();
    progress.setValue(0);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 60 }).start();
  };

  const widthPct = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <Animated.View style={{ flex: 1, transform: [{ scale }] }}>
      <TouchableOpacity
        testID={testID}
        onPressIn={start}
        onPressOut={cancel}
        activeOpacity={1}
        style={[styles.holdBtn, { flex: 1 }, style]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { width: widthPct, backgroundColor: resolvedFill, borderRadius: 12 }]} />
        <Text style={[styles.holdBtnText, textStyle]}>{label}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function ActionHeader({ gem, onRefresh }: Props) {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { refreshWallet, refreshGems, setPendingGemData } = useApp();

  // ── Hold to Edit ────────────────────────────────────────────────────────────
  const handleEdit = () => {
    router.push(`/gem/new?gemId=${gem.id}&houseId=${gem.house_id}`);
  };

  // ── Hold to Stop / Resume ────────────────────────────────────────────────────
  const handleToggleStatus = async () => {
    const { stopGem, renewGem } = await import('../../services/database');
    if (gem.status === 'active') {
      await stopGem(gem.id);
    } else {
      await renewGem(gem.id);
    }
    await refreshGems(gem.house_id);
    await onRefresh?.();
    router.back();
  };

  // ── Hold to Delete ───────────────────────────────────────────────────────────
  const handleDelete = () => {
    Alert.alert(
      t('ah.delete_confirm_title', { defaultValue: 'Delete Gem?' }),
      t('ah.delete_confirm_msg', { defaultValue: 'This cannot be undone.' }),
      [
        { text: t('ah.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
        {
          text: t('ah.delete', { defaultValue: 'Delete' }),
          style: 'destructive',
          onPress: async () => {
            const { deleteGem } = await import('../../services/database');
            await deleteGem(gem.id);
            await refreshGems(gem.house_id);
            router.back();
          },
        },
      ]
    );
  };

  // ── Hold to Duplicate ────────────────────────────────────────────────────────
  const handleDuplicate = async () => {
    Alert.alert(
      t('gn.hold_to_duplicate'),
      t('gn.clone_with_logs_query'),
      [
        { text: t('ah.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
        {
          text: t('gn.clone_settings_only'),
          onPress: () => initiateClone(false),
        },
        {
          text: t('gn.clone_with_logs'),
          onPress: () => initiateClone(true),
        },
      ]
    );
  };

  const initiateClone = async (withLogs: boolean) => {
    // Check house capacity
    const existingGems = await getGems(gem.house_id);
    const nextIdx = await getSmallestGemIndex(gem.house_id);
    const isFull = nextIdx === -1;

    if (isFull) {
      // House is full — navigate with cloneFromId and let new.tsx show house picker
      Alert.alert(
        t('gn.house_full_redirect'),
        undefined,
        [
          { text: t('ah.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
          {
            text: t('gn.select_house', { defaultValue: 'Select House' }),
            onPress: () => router.push(
              `/gem/new?cloneFromId=${gem.id}&cloneWithLogs=${withLogs ? '1' : '0'}&houseId=${gem.house_id}&houseFull=1`
            ),
          },
        ]
      );
      return;
    }

    router.push(`/gem/new?cloneFromId=${gem.id}&cloneWithLogs=${withLogs ? '1' : '0'}&houseId=${gem.house_id}`);
  };

  const accent = colors.accent;
  const isActive = gem.status === 'active';

  return (
    <View style={styles.container} testID="action-header">
      <View style={styles.row}>
        {/* Hold to Edit */}
        <HoldButton
          testID="hold-to-edit-btn"
          label={t('ah.hold_to_edit', { defaultValue: 'Hold to Edit' })}
          onConfirm={handleEdit}
          style={{ backgroundColor: accent }}
          textStyle={{ color: '#fff' }}
        />
        {/* Hold to Stop / Resume */}
        <HoldButton
          testID="hold-to-stop-btn"
          label={isActive
            ? t('ah.hold_to_stop', { defaultValue: 'Hold to Stop' })
            : t('ah.hold_to_resume', { defaultValue: 'Hold to Resume' })}
          onConfirm={handleToggleStatus}
          style={{ backgroundColor: isActive ? '#F59E0B' : '#22C55E' }}
          textStyle={{ color: '#fff' }}
        />
      </View>
      <View style={styles.row}>
        {/* Hold to Delete */}
        <HoldButton
          testID="hold-to-delete-btn"
          label={t('ah.hold_to_delete', { defaultValue: 'Hold to Delete' })}
          onConfirm={handleDelete}
          style={{ backgroundColor: '#EF4444' }}
          textStyle={{ color: '#fff' }}
        />
        {/* Hold to Duplicate */}
        <HoldButton
          testID="hold-to-duplicate-btn"
          label={t('gn.hold_to_duplicate')}
          holdDuration={1400}
          onConfirm={handleDuplicate}
          style={{ backgroundColor: colors.bg.card, borderWidth: 1.5, borderColor: accent }}
          textStyle={{ color: accent }}
          fillColor={accent + '55'}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  holdBtn: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  holdBtnText: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  ghostBtnText: { fontSize: 13, fontWeight: '600' },
});
