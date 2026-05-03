import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, Modal, KeyboardAvoidingView,
  Platform, ScrollView, StyleSheet, Alert, Keyboard
} from 'react-native';
import { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useTranslation } from 'react-i18next';
import { upsertGemLog, deleteGemLogForDate, GemLog } from '../../services/database';
import { roundCurrency, getCurrencySymbol, maskAmountInput, multiplyAndRound } from '../../utils/currency';

export type LogStatus = 'completed' | 'missed' | null;

export interface LogEntryModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: () => void;
  // Required data
  gemId: number;
  gemName?: string;
  date: string; // yyyy-MM-dd format
  dateLabel: string; // Formatted date for display
  accent: string;
  // Default values (from gem settings)
  defaultAmount?: number;
  defaultQuantity?: number;
  defaultPenaltyAmount?: number;
  defaultPenaltyQuantity?: number;
  unitLabel?: string;
  // Pre-fill from existing log (for editing)
  existingLog?: GemLog | null;
  // Optional callbacks for alarm handling
  onLogCompleted?: () => void;
  // Test IDs prefix (for different contexts)
  testIdPrefix?: string;
}

export default function LogEntryModal({
  visible,
  onClose,
  onSave,
  gemId,
  gemName,
  date,
  dateLabel,
  accent,
  defaultAmount = 0,
  defaultQuantity = 1,
  defaultPenaltyAmount = 0,
  defaultPenaltyQuantity = 0,
  unitLabel = '',
  existingLog,
  onLogCompleted,
  testIdPrefix = 'log',
}: LogEntryModalProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  // ── Keyboard-aware bottom padding (the "Keypad Clue") ────────────────────
  // When keyboard is OPEN, KeyboardAvoidingView lifts the entire layout —
  // our regular padding is sufficient. When keyboard is CLOSED, the modal
  // snaps back and the Save/Cancel row lands under Android's gesture-nav
  // bar / 3-button nav buttons. Force-add 64 dp ONLY when keyboard is hidden.
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);
  const bottomLift = keyboardVisible
    ? Math.max(insets.bottom, 16)         // keyboard up → standard inset
    : Math.max(insets.bottom + 16, 64);   // keyboard down → guaranteed 64 dp lift
  const currencySymbol = getCurrencySymbol();
  const MAX_LOG_AMOUNT = 1_000_000_000;

  // Form state
  const [status, setStatus] = useState<LogStatus>(null);
  const [amount, setAmount] = useState('');
  const [quantity, setQuantity] = useState('');
  const [penaltyAmount, setPenaltyAmount] = useState('');
  const [penaltyQuantity, setPenaltyQuantity] = useState('');
  const [adjustment, setAdjustment] = useState('0');
  const [notes, setNotes] = useState('');

  // Reset form when modal opens or existing log changes
  useEffect(() => {
    if (visible) {
      if (existingLog) {
        // Editing existing log
        setStatus(existingLog.log_status as LogStatus);
        if (existingLog.log_status === 'completed') {
          // ⚠️ DB stores `amount` = TOTAL (unit × qty + adjustment). For the
          // Amount input we must reconstruct the UNIT amount = (total - adj) / qty.
          // Without this, re-opening a log with qty>1 was loading the total
          // into the Amount field, then the modal multiplied by qty AGAIN
          // → user-reported edit bug.
          const storedTotal = existingLog.amount || 0;
          const storedQty = existingLog.quantity || defaultQuantity || 1;
          const storedAdj = existingLog.adjustment || 0;
          const unitAmt = storedQty > 0 ? (storedTotal - storedAdj) / storedQty : storedTotal;
          setAmount(String(roundCurrency(unitAmt)));
          setQuantity(String(storedQty));
          setPenaltyAmount(String(defaultPenaltyAmount));
          setPenaltyQuantity(String(defaultPenaltyQuantity));
        } else if (existingLog.log_status === 'missed') {
          setAmount(String(defaultAmount));
          setQuantity(String(defaultQuantity));
          setPenaltyAmount(String(existingLog.penalty_amount || defaultPenaltyAmount));
          setPenaltyQuantity(String(existingLog.penalty_quantity || defaultPenaltyQuantity));
        }
        setAdjustment(String(existingLog.adjustment || 0));
        setNotes(existingLog.notes || '');
      } else {
        // New log - reset with defaults
        setStatus(null);
        setAmount(String(defaultAmount));
        setQuantity(String(defaultQuantity));
        setPenaltyAmount(String(defaultPenaltyAmount));
        setPenaltyQuantity(String(defaultPenaltyQuantity));
        setAdjustment('0');
        setNotes('');
      }
    }
  }, [visible, existingLog, defaultAmount, defaultQuantity, defaultPenaltyAmount, defaultPenaltyQuantity]);

  // Input validation with mutual auto-fill and ±1B cap
  const handleAmountChange = useCallback((text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(quantity) === 0 || quantity === '')) {
      setQuantity('1');
    }
  }, [quantity]);

  const handleQuantityChange = useCallback((text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(amount) === 0 || amount === '')) {
      setAmount(String(defaultAmount));
    }
  }, [amount, defaultAmount]);

  const handlePenaltyAmountChange = useCallback((text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setPenaltyAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(penaltyQuantity) === 0 || penaltyQuantity === '')) {
      setPenaltyQuantity('1');
    }
  }, [penaltyQuantity]);

  const handlePenaltyQuantityChange = useCallback((text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setPenaltyQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(penaltyAmount) === 0 || penaltyAmount === '')) {
      setPenaltyAmount(String(defaultPenaltyAmount));
    }
  }, [penaltyAmount, defaultPenaltyAmount]);

  const handleAdjustmentChange = useCallback((text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setAdjustment(capped);
  }, []);

  // Calculate totals for display
  const completedTotal = (() => {
    const a = roundCurrency(parseFloat(amount) || 0);
    const q = roundCurrency(parseFloat(quantity) || 1);
    const adj = roundCurrency(parseFloat(adjustment) || 0);
    return roundCurrency(multiplyAndRound(a, q) + adj);
  })();

  const missedTotal = (() => {
    const pAmt = roundCurrency(parseFloat(penaltyAmount) || 0);
    const pQty = roundCurrency(parseFloat(penaltyQuantity) || 0);
    const adj = roundCurrency(parseFloat(adjustment) || 0);
    return roundCurrency(multiplyAndRound(pAmt, pQty) + adj);
  })();

  // Save handler
  const handleSave = async () => {
    if (!date) return;

    try {
      if (status === null) {
        // Clear action: delete the log entry
        await deleteGemLogForDate(gemId, date);
      } else if (status === 'completed') {
        const amt = roundCurrency(parseFloat(amount) || 0);
        const qty = roundCurrency(parseFloat(quantity) || 1);
        const adj = roundCurrency(parseFloat(adjustment) || 0);
        const total = roundCurrency(multiplyAndRound(amt, qty) + adj);
        await upsertGemLog(gemId, date, total, notes, status, qty, 0, 0, adj);
        onLogCompleted?.();
      } else if (status === 'missed') {
        const pAmt = roundCurrency(parseFloat(penaltyAmount) || 0);
        const pQty = roundCurrency(parseFloat(penaltyQuantity) || 0);
        const adj = roundCurrency(parseFloat(adjustment) || 0);
        const total = roundCurrency(multiplyAndRound(pAmt, pQty) + adj);
        await upsertGemLog(gemId, date, total, notes, status, 0, pAmt, pQty, adj);
        onLogCompleted?.();
      }

      onSave();
      onClose();
    } catch (e: any) {
      Alert.alert('Error', `Failed to save log: ${e.message}`);
    }
  };

  const STATUS_OPTIONS = [
    { key: null, label: t('ca.clear'), color: '#888', bg: '#3F3F46' },
    { key: 'completed', label: t('ca.done'), color: '#22C55E', bg: '#22C55E' },
    { key: 'missed', label: t('ca.missed'), color: '#EF4444', bg: '#EF4444' },
  ];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      /* No statusBarTranslucent — let Android reserve nav-bar space at OS level. */
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* OUTER: full-screen flex container that anchors child to bottom */}
        <View style={[styles.overlay, { backgroundColor: colors.bg.overlay }]}>
          {/* INNER SHEET: plain View sized to content; bottomLift dynamically
              switches between regular padding (keyboard open) and a guaranteed
              64 dp lift (keyboard closed, addressing the "Keypad Clue"). */}
          <View style={[styles.modalBox, {
            backgroundColor: colors.bg.tertiary,
            paddingBottom: bottomLift,
          }]}>
            <ScrollView
              testID={`${testIdPrefix}-modal-scroll`}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: '80%' }}
              contentContainerStyle={styles.scrollContent}
            >
              {/* Header */}
              <Text style={[styles.title, { color: colors.text.primary }]}>
                {t('ca.log_title')} — {dateLabel}
              </Text>
              {gemName && (
                <Text style={[styles.gemNameLine, { color: colors.text.secondary }]}>
                  {t('ca.gem_prefix')}: <Text style={{ color: accent, fontWeight: '700' }}>{gemName}</Text>
                </Text>
              )}

              {/* Status Selector */}
              <Text style={[styles.label, { color: colors.text.secondary }]}>{t('ca.status_label')}</Text>
              <View style={styles.statusRow}>
                {STATUS_OPTIONS.map(({ key, label, color, bg }) => {
                  const isSelected = status === key;
                  return (
                    <TouchableOpacity
                      key={String(key)}
                      testID={`${testIdPrefix}-status-${key === null ? 'clear' : key}`}
                      style={[
                        styles.statusBtn,
                        { borderColor: isSelected ? bg : color + '60' },
                        isSelected && { backgroundColor: bg },
                      ]}
                      onPress={() => setStatus(key as LogStatus)}
                    >
                      <Text style={[styles.statusBtnText, { color: isSelected ? '#fff' : color }]}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Done Fields */}
              {status === 'completed' && (
                <>
                  <Text style={[styles.label, { color: colors.text.secondary }]}>
                    {t('ca.amount')} ({currencySymbol})
                  </Text>
                  <TextInput
                    testID={`${testIdPrefix}-amount-input`}
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder={`${t('ca.amount')} ${currencySymbol}`}
                    placeholderTextColor={colors.text.tertiary}
                    value={amount}
                    onChangeText={handleAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.label, { color: colors.text.secondary }]}>
                    {t('ca.quantity')}{unitLabel ? ` (${unitLabel})` : ''}
                  </Text>
                  <TextInput
                    testID={`${testIdPrefix}-quantity-input`}
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder={t('ca.quantity')}
                    placeholderTextColor={colors.text.tertiary}
                    value={quantity}
                    onChangeText={handleQuantityChange}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Missed Fields */}
              {status === 'missed' && (
                <>
                  <Text style={[styles.label, { color: '#EF4444' }]}>
                    {t('ca.penalty_amt')}
                  </Text>
                  <TextInput
                    testID={`${testIdPrefix}-penalty-amount-input`}
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: '#EF444440', color: '#EF4444' }]}
                    placeholder="-100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={penaltyAmount}
                    onChangeText={handlePenaltyAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.label, { color: '#EF4444' }]}>
                    {t('ca.penalty_qty')}{unitLabel ? ` (${unitLabel})` : ''}
                  </Text>
                  <TextInput
                    testID={`${testIdPrefix}-penalty-quantity-input`}
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: '#EF444440', color: '#EF4444' }]}
                    placeholder={t('ca.penalty_qty')}
                    placeholderTextColor={colors.text.tertiary}
                    value={penaltyQuantity}
                    onChangeText={handlePenaltyQuantityChange}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Adjustment (visible for both Done and Missed) */}
              {status !== null && (
                <>
                  <Text style={[styles.label, { color: colors.text.secondary }]}>
                    {t('ca.adjustment')}
                  </Text>
                  <TextInput
                    testID={`${testIdPrefix}-adjustment-input`}
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder="0.00 (add or subtract)"
                    placeholderTextColor={colors.text.tertiary}
                    value={adjustment}
                    onChangeText={handleAdjustmentChange}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Total Preview */}
              {status === 'completed' && (
                <View style={[styles.totalBox, { borderColor: '#22C55E40' }]}>
                  <Text style={{ color: '#22C55E', fontSize: 11, fontWeight: '600' }}>{t('ca.calc_preview')}</Text>
                  <Text style={{ color: '#22C55E', fontSize: 18, fontWeight: '800' }}>
                    {currencySymbol}{completedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Text>
                  <Text style={{ color: colors.text.tertiary, fontSize: 10 }}>
                    {t('ca.calc_formula', { adj: '' })}
                  </Text>
                </View>
              )}

              {status === 'missed' && (
                <View style={[styles.totalBox, { borderColor: '#EF444440' }]}>
                  <Text style={{ color: '#EF4444', fontSize: 11, fontWeight: '600' }}>{t('ca.penalty_preview')}</Text>
                  <Text style={{ color: '#EF4444', fontSize: 18, fontWeight: '800' }}>
                    {currencySymbol}{missedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Text>
                  <Text style={{ color: colors.text.tertiary, fontSize: 10 }}>
                    {t('ca.penalty_formula', { adj: '' })}
                  </Text>
                </View>
              )}

              {/* Notes */}
              <Text style={[styles.label, { color: colors.text.secondary }]}>{t('ca.notes')}</Text>
              <TextInput
                testID={`${testIdPrefix}-notes-input`}
                style={[styles.input, styles.notesInput, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                placeholder={t('ca.notes')}
                placeholderTextColor={colors.text.tertiary}
                value={notes}
                onChangeText={setNotes}
                maxLength={30}
                multiline
              />
            </ScrollView>

            {/* Action Buttons — siblings of the ScrollView (NOT inside it),
                so they stay pinned at the bottom of the sheet and never
                scroll under the gesture-nav bar. The sheet's own
                paddingBottom = insets.bottom + 16 lifts them comfortably. */}
            <View style={[styles.buttonRow, { paddingHorizontal: 20, paddingTop: 12 }]}>
              <TouchableOpacity
                testID={`${testIdPrefix}-cancel-btn`}
                style={[styles.cancelBtn, { borderColor: colors.border.base }]}
                onPress={onClose}
              >
                <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>{t('ca.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID={`${testIdPrefix}-save-btn`}
                style={[styles.saveBtn, { backgroundColor: accent }]}
                onPress={handleSave}
              >
                <Text style={styles.saveBtnText}>{t('ca.save')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  modalBox: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
  },
  scrollContent: { padding: 20, gap: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  gemNameLine: { fontSize: 13 },
  label: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 2,
  },
  statusBtnText: { fontSize: 12, fontWeight: '800' },
  input: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    borderWidth: 1,
  },
  notesInput: { minHeight: 60, textAlignVertical: 'top' },
  totalBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  buttonRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
});
