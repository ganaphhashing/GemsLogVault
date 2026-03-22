import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useThemeColors } from '../../hooks/useThemeColors';

export interface ConfirmButton {
  text: string;
  onPress: () => void;
  variant?: 'default' | 'cancel' | 'destructive' | 'primary';
}

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  buttons: ConfirmButton[];
  onDismiss: () => void;
}

export default function ConfirmModal({ visible, title, message, buttons, onDismiss }: Props) {
  const colors = useThemeColors();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <View style={[styles.box, {
          backgroundColor: colors.bg.tertiary,
          borderColor: colors.border.subtle,
        }]}>
          <Text style={[styles.title, { color: colors.text.primary }]}>{title}</Text>
          {message ? (
            <Text style={[styles.message, { color: colors.text.secondary }]}>{message}</Text>
          ) : null}
          <View style={styles.btnCol}>
            {buttons.map((btn, i) => {
              const isCancel = btn.variant === 'cancel';
              const isDestructive = btn.variant === 'destructive';
              const isPrimary = btn.variant === 'primary';
              const bg = isDestructive ? '#EF444422' : isPrimary ? colors.accent + '22' : colors.bg.card;
              const border = isDestructive ? '#EF4444' : isPrimary ? colors.accent : colors.border.base;
              const textColor = isDestructive ? '#EF4444' : isPrimary ? colors.accent : colors.text.secondary;

              return (
                <TouchableOpacity
                  key={i}
                  testID={`confirm-modal-btn-${i}`}
                  onPress={() => { onDismiss(); btn.onPress(); }}
                  style={[styles.btn, { backgroundColor: bg, borderColor: border }]}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.btnText, { color: textColor }, isCancel && styles.cancelText]}>
                    {btn.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  box: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  btnCol: {
    gap: 8,
    marginTop: 8,
  },
  btn: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  btnText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  cancelText: {
    fontWeight: '500',
    fontSize: 13,
  },
});
