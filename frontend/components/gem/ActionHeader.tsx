import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Animated, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useApp } from '../../store/AppContext';
import { Gem, getGems, getSmallestGemIndex, stopGem, deleteGem } from '../../services/database';
import { cancelGemNotification } from '../../services/alarmService';
import { stopStepSubscription } from '../../services/stepTrackerService';
import ConfirmModal from '../ui/ConfirmModal';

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
  const { refreshGems } = useApp();

  // ── Modal states ─────────────────────────────────────────────────────────
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [showHouseFullModal, setShowHouseFullModal] = useState(false);
  const pendingWithLogs = useRef(false);

  // ── Hold to Edit ────────────────────────────────────────────────────────────
  const handleEdit = () => {
    router.push(`/gem/new?gemId=${gem.id}&houseId=${gem.house_id}`);
  };

  // ── Hold to Stop / Resume ────────────────────────────────────────────────────
  const handleToggleStatus = async () => {
    if (gem.status === 'active') {
      // Stop: update status and stay on the gem page
      await stopGem(gem.id);
      if (gem.gem_uuid) await cancelGemNotification(gem.gem_uuid);
      // Stop step subscription immediately if this is a step tracker gem
      if (gem.is_step_tracker === 1) stopStepSubscription(gem.id);
      await refreshGems(gem.house_id);
      await onRefresh?.();
      // Intentionally NO router.back() — user stays on this page
    } else {
      // Resume: route to edit form so bar economy is consumed on save
      router.push(`/gem/new?gemId=${gem.id}&houseId=${gem.house_id}`);
    }
  };

  // ── Hold to Delete ───────────────────────────────────────────────────────────
  const handleDelete = () => {
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    await deleteGem(gem.id);
    await refreshGems(gem.house_id);
    router.back();
  };

  // ── Hold to Duplicate ────────────────────────────────────────────────────────
  const handleDuplicate = () => {
    setShowDuplicateModal(true);
  };

  const initiateClone = async (withLogs: boolean) => {
    const nextIdx = await getSmallestGemIndex(gem.house_id);
    const isFull = nextIdx === -1;

    if (isFull) {
      pendingWithLogs.current = withLogs;
      setShowHouseFullModal(true);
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
          label={t('ah.hold_edit')}
          onConfirm={handleEdit}
          style={{ backgroundColor: accent }}
          textStyle={{ color: '#fff' }}
        />
        {/* Hold to Stop / Resume */}
        <HoldButton
          testID="hold-to-stop-btn"
          label={isActive
            ? t('ah.hold_stop')
            : t('ah.hold_resume', { defaultValue: 'Hold to Resume' })}
          onConfirm={handleToggleStatus}
          style={{ backgroundColor: isActive ? '#F59E0B' : '#22C55E' }}
          textStyle={{ color: '#fff' }}
        />
      </View>
      <View style={styles.row}>
        {/* Hold to Delete */}
        <HoldButton
          testID="hold-to-delete-btn"
          label={t('ah.hold_delete')}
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

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        visible={showDeleteModal}
        title={t('ah.delete_title')}
        message={t('ah.delete_msg')}
        onDismiss={() => setShowDeleteModal(false)}
        buttons={[
          {
            text: t('ah.delete'),
            variant: 'destructive',
            onPress: confirmDelete,
          },
          {
            text: t('ah.cancel'),
            variant: 'cancel',
            onPress: () => {},
          },
        ]}
      />

      {/* Duplicate Options Modal */}
      <ConfirmModal
        visible={showDuplicateModal}
        title={t('gn.hold_to_duplicate')}
        message={t('gn.clone_with_logs_query')}
        onDismiss={() => setShowDuplicateModal(false)}
        buttons={[
          {
            text: t('gn.clone_with_logs'),
            variant: 'primary',
            onPress: () => initiateClone(true),
          },
          {
            text: t('gn.clone_settings_only'),
            variant: 'default',
            onPress: () => initiateClone(false),
          },
          {
            text: t('ah.cancel', { defaultValue: 'Cancel' }),
            variant: 'cancel',
            onPress: () => {},
          },
        ]}
      />

      {/* House Full Modal */}
      <ConfirmModal
        visible={showHouseFullModal}
        title={t('gn.house_full_redirect')}
        onDismiss={() => setShowHouseFullModal(false)}
        buttons={[
          {
            text: t('gn.select_house', { defaultValue: 'Select House' }),
            variant: 'primary',
            onPress: () => router.push(
              `/gem/new?cloneFromId=${gem.id}&cloneWithLogs=${pendingWithLogs.current ? '1' : '0'}&houseId=${gem.house_id}&houseFull=1`
            ),
          },
          {
            text: t('ah.cancel', { defaultValue: 'Cancel' }),
            variant: 'cancel',
            onPress: () => {},
          },
        ]}
      />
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
});
