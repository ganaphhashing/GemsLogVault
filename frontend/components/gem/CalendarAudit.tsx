import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, Modal, TextInput, KeyboardAvoidingView,
  Platform, ScrollView, StyleSheet, Alert, ActivityIndicator
} from 'react-native';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay } from 'date-fns';
import { Colors } from '../../constants/Colors';
import { getLogsForRange, getAudit, upsertGemLog, deleteGemLogForDate, AuditEntry, GemLog } from '../../services/database';
import { formatTimestamp12h } from '../../utils/periodUtils';

interface Props {
  gemId: number;
  accent: string;
  gemFrequency?: string;
  gemFrequencyDetails?: string;
  defaultAmount?: number;
  defaultQuantity?: number;
  defaultPenaltyAmount?: number;
  defaultPenaltyQuantity?: number;
  unitLabel?: string;
}

type LogStatus = 'completed' | 'missed' | null;

function padStart(n: number) { return String(n).padStart(2, '0'); }

export default function CalendarAudit({
  gemId, accent, gemFrequency, gemFrequencyDetails, defaultAmount,
  defaultQuantity = 1, defaultPenaltyAmount = 0, defaultPenaltyQuantity = 0, unitLabel = '',
}: Props) {
  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(today);
  const [logs, setLogs] = useState<GemLog[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalAmount, setModalAmount] = useState('');
  const [modalQuantity, setModalQuantity] = useState('');
  const [modalPenaltyAmount, setModalPenaltyAmount] = useState('');
  const [modalPenaltyQuantity, setModalPenaltyQuantity] = useState('');
  const [modalAdjustment, setModalAdjustment] = useState('0');
  const [modalNotes, setModalNotes] = useState('');
  const [modalStatus, setModalStatus] = useState<LogStatus>(null);
  const [showBulkFill, setShowBulkFill] = useState(false);
  const [bulkStartDate, setBulkStartDate] = useState('');
  const [bulkEndDate, setBulkEndDate] = useState('');
  const [bulkAmount, setBulkAmount] = useState('');
  const [bulkFilling, setBulkFilling] = useState(false);

  const loadData = useCallback(async () => {
    const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
    const [l, a] = await Promise.all([
      getLogsForRange(gemId, start, end),
      getAudit(gemId),
    ]);
    setLogs(l);
    setAudit(a);
  }, [gemId, currentMonth]);

  useEffect(() => { loadData(); }, [loadData]);

  const logMap: Record<string, { amount: number; quantity: number; status: string }> = {};
  for (const l of logs) logMap[l.log_date] = { amount: l.amount, quantity: l.quantity ?? 0, status: l.log_status ?? 'completed' };

  const days = eachDayOfInterval({ start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) });
  const firstDow = getDay(days[0]);

  const openDay = (date: string) => {
    const existing = logs.find(l => l.log_date === date);
    const existingStatus = existing?.log_status as LogStatus ?? null;
    setSelectedDate(date);
    setModalStatus(existingStatus);
    setModalAdjustment(String(existing?.adjustment ?? 0));
    setModalNotes(existing?.notes ?? '');
    if (existingStatus === 'missed') {
      setModalPenaltyAmount(String(existing?.penalty_amount ?? defaultPenaltyAmount));
      setModalPenaltyQuantity(String(existing?.penalty_quantity ?? defaultPenaltyQuantity));
      setModalAmount('');
      setModalQuantity('');
    } else {
      setModalAmount(existing ? String(existing.amount) : (defaultAmount ? String(defaultAmount) : ''));
      setModalQuantity(String(existing?.quantity ?? defaultQuantity));
      setModalPenaltyAmount('');
      setModalPenaltyQuantity('');
    }
    setModalVisible(true);
  };

  // Expose openDay for external use (pencil button from dashboard)
  (CalendarAudit as any)._openDay = openDay;

  const saveLog = async () => {
    if (!selectedDate) return;
    if (modalStatus === null) {
      await deleteGemLogForDate(gemId, selectedDate);
    } else if (modalStatus === 'missed') {
      const pAmt = parseFloat(modalPenaltyAmount) || 0;
      const pQty = parseFloat(modalPenaltyQuantity) || 0;
      const adj = parseFloat(modalAdjustment) || 0;
      await upsertGemLog(gemId, selectedDate, pAmt, modalNotes, 'missed', 0, pAmt, pQty, adj);
    } else {
      const amount = parseFloat(modalAmount) || 0;
      const qty = parseFloat(modalQuantity) || 0;
      const adj = parseFloat(modalAdjustment) || 0;
      await upsertGemLog(gemId, selectedDate, amount, modalNotes, modalStatus, qty, 0, 0, adj);
    }
    setModalVisible(false);
    loadData();
  };

  const handleBulkFill = async () => {
    if (!bulkStartDate || !bulkEndDate) {
      Alert.alert('Required', 'Please enter both start and end dates.');
      return;
    }
    const start = new Date(bulkStartDate);
    const end = new Date(bulkEndDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      Alert.alert('Invalid Range', 'Please enter a valid date range (YYYY-MM-DD).');
      return;
    }
    setBulkFilling(true);
    try {
      const amount = parseFloat(bulkAmount) || 0;
      const loggedDates = new Set(logs.map(l => l.log_date));
      const days = eachDayOfInterval({ start, end });
      let filled = 0;
      const scheduledDayNums = gemFrequency === 'select_days' && gemFrequencyDetails
        ? gemFrequencyDetails.split(',').map(Number).filter(d => !isNaN(d) && d >= 0 && d <= 6)
        : null;
      for (const day of days) {
        const dateStr = format(day, 'yyyy-MM-dd');
        if (scheduledDayNums && !scheduledDayNums.includes(day.getDay())) continue;
        if (!loggedDates.has(dateStr)) {
          await upsertGemLog(gemId, dateStr, amount, 'Bulk fill', 'completed');
          filled++;
        }
      }
      setShowBulkFill(false);
      await loadData();
      Alert.alert('Done', `Filled ${filled} unlogged day${filled !== 1 ? 's' : ''}.`);
    } finally {
      setBulkFilling(false);
    }
  };

  const prevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  const isToday = (d: Date) => format(d, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd');

  const STATUS_COLOR: Record<string, string> = {
    completed: '#22C55E',
    missed: '#EF4444',
  };

  return (
    <View style={styles.container} testID="calendar-audit">
      {/* Calendar Header */}
      <View style={styles.calHeader}>
        <TouchableOpacity testID="prev-month-btn" onPress={prevMonth} style={styles.navBtn}>
          <Text style={styles.navText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.monthLabel}>{format(currentMonth, 'MMMM yyyy')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            testID="bulk-fill-btn"
            style={[styles.bulkBtn, { borderColor: accent }]}
            onPress={() => {
              setBulkStartDate(format(startOfMonth(currentMonth), 'yyyy-MM-dd'));
              setBulkEndDate(format(endOfMonth(currentMonth), 'yyyy-MM-dd'));
              setBulkAmount(defaultAmount ? String(defaultAmount) : '');
              setShowBulkFill(true);
            }}
          >
            <Text style={[styles.bulkBtnText, { color: accent }]}>Bulk</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="next-month-btn" onPress={nextMonth} style={styles.navBtn}>
            <Text style={styles.navText}>›</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Day of week headers */}
      <View style={styles.dowRow}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Text key={i} style={styles.dowText}>{d}</Text>
        ))}
      </View>

      {/* Calendar Grid */}
      <View style={styles.grid}>
        {Array.from({ length: firstDow }).map((_, i) => (
          <View key={`empty-${i}`} style={styles.dayCell} />
        ))}
        {days.map(d => {
          const dateStr = format(d, 'yyyy-MM-dd');
          const entry = logMap[dateStr];
          const statusColor = entry ? STATUS_COLOR[entry.status] : undefined;
          return (
            <TouchableOpacity
              key={dateStr}
              testID={`day-${dateStr}`}
              style={[
                styles.dayCell,
                isToday(d) && styles.todayCell,
                entry && { borderColor: statusColor, borderWidth: 1.5 },
              ]}
              onPress={() => openDay(dateStr)}
            >
              <Text style={[styles.dayNum, isToday(d) && { color: accent }]}>
                {d.getDate()}
              </Text>
              {entry && (
                <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              )}
              {entry && entry.amount > 0 && (
                <Text style={[styles.dayAmt, { color: statusColor ?? accent }]} numberOfLines={1}>
                  ₹{entry.amount >= 1000 ? `${(entry.amount / 1000).toFixed(1)}k` : entry.amount.toFixed(2)}
                  {entry.quantity > 0 ? ` · ${entry.quantity <= 99 ? entry.quantity.toFixed(1) : '99+'}${unitLabel ? unitLabel.slice(0, 2) : ''}` : ''}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <View style={[styles.legendDot, { backgroundColor: '#22C55E' }]} />
        <Text style={styles.legendText}>Done</Text>
        <View style={[styles.legendDot, { backgroundColor: '#EF4444', marginLeft: 12 }]} />
        <Text style={styles.legendText}>Missed</Text>
      </View>

      {/* Audit Log */}
      <Text style={styles.auditTitle}>Change History</Text>
      {audit.length === 0 ? (
        <Text style={styles.emptyText}>No history yet.</Text>
      ) : (
        audit.slice(0, 20).map(entry => (
          <View key={entry.id} style={styles.auditRow} testID={`audit-${entry.id}`}>
            <View style={[styles.auditDot, { backgroundColor: accent }]} />
            <View style={styles.auditContent}>
              <Text style={styles.auditAction}>{entry.action.toUpperCase()}</Text>
              <Text style={styles.auditDetails}>{entry.details}</Text>
            </View>
            <Text style={styles.auditTime}>
              {formatTimestamp12h(entry.timestamp)}
            </Text>
          </View>
        ))
      )}

      {/* Bulk Fill Modal */}
      <Modal visible={showBulkFill} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>Bulk Fill</Text>
              <Text style={styles.bulkDesc}>Fill all unlogged days in range with the specified amount.</Text>
              <TextInput testID="bulk-start-input" style={styles.input} placeholder="Start Date (YYYY-MM-DD)" placeholderTextColor="#666" value={bulkStartDate} onChangeText={setBulkStartDate} />
              <TextInput testID="bulk-end-input" style={styles.input} placeholder="End Date (YYYY-MM-DD)" placeholderTextColor="#666" value={bulkEndDate} onChangeText={setBulkEndDate} />
              <TextInput testID="bulk-amount-input" style={styles.input} placeholder="Amount per day (₹)" placeholderTextColor="#666" value={bulkAmount} onChangeText={setBulkAmount} keyboardType="numeric" />
              <View style={styles.modalBtns}>
                <TouchableOpacity testID="cancel-bulk-btn" style={styles.cancelBtn} onPress={() => setShowBulkFill(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="confirm-bulk-btn" style={[styles.saveBtn, { backgroundColor: accent }]} onPress={handleBulkFill} disabled={bulkFilling}>
                  {bulkFilling ? <ActivityIndicator color="#000" /> : <Text style={styles.saveBtnText}>Fill</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Log Modal with Tri-State Status */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>{selectedDate}</Text>

              {/* Tri-State Status Selector — high contrast fill */}
              <Text style={styles.statusLabel}>Status</Text>
              <View style={styles.statusRow} testID="log-status-row">
                {([
                  { key: null,        label: 'Clear',  color: '#888',    bg: '#3F3F46' },
                  { key: 'completed', label: 'Done',   color: '#22C55E', bg: '#22C55E' },
                  { key: 'missed',    label: 'Missed', color: '#EF4444', bg: '#EF4444' },
                ] as const).map(({ key, label, color, bg }) => {
                  const isSelected = modalStatus === key;
                  return (
                    <TouchableOpacity
                      key={String(key)}
                      testID={`status-${key === null ? 'clear' : key === 'completed' ? 'done' : 'missed'}-btn`}
                      style={[
                        styles.statusBtn,
                        { borderColor: isSelected ? bg : color + '60' },
                        isSelected && { backgroundColor: bg },
                      ]}
                      onPress={() => setModalStatus(key as LogStatus)}
                    >
                      <Text style={[styles.statusBtnText, { color: isSelected ? '#fff' : color }]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Dynamic fields based on status */}
              {modalStatus === 'completed' && (
                <>
                  <Text style={styles.inputLabel}>Amount (₹)</Text>
                  <TextInput
                    testID="log-amount-input"
                    style={styles.input}
                    placeholder="Amount ₹ (negative for refunds)"
                    placeholderTextColor="#666"
                    value={modalAmount}
                    onChangeText={setModalAmount}
                    keyboardType="numbers-and-punctuation"
                  />
                  <Text style={styles.inputLabel}>Quantity {unitLabel ? `(${unitLabel})` : ''}</Text>
                  <TextInput
                    testID="log-quantity-input"
                    style={styles.input}
                    placeholder="Quantity"
                    placeholderTextColor="#666"
                    value={modalQuantity}
                    onChangeText={setModalQuantity}
                    keyboardType="decimal-pad"
                  />
                </>
              )}
              {modalStatus === 'missed' && (
                <>
                  <Text style={[styles.inputLabel, { color: '#EF4444' }]}>Penalty Amount (₹)</Text>
                  <TextInput
                    testID="log-penalty-amount-input"
                    style={[styles.input, { borderColor: '#EF444440' }]}
                    placeholder="Penalty Amount ₹"
                    placeholderTextColor="#666"
                    value={modalPenaltyAmount}
                    onChangeText={setModalPenaltyAmount}
                    keyboardType="decimal-pad"
                  />
                  <Text style={[styles.inputLabel, { color: '#EF4444' }]}>Penalty Quantity {unitLabel ? `(${unitLabel})` : ''}</Text>
                  <TextInput
                    testID="log-penalty-quantity-input"
                    style={[styles.input, { borderColor: '#EF444440' }]}
                    placeholder="Penalty Qty"
                    placeholderTextColor="#666"
                    value={modalPenaltyQuantity}
                    onChangeText={setModalPenaltyQuantity}
                    keyboardType="decimal-pad"
                  />
                </>
              )}
              {/* Adjustment — always shown when a status is selected */}
              {modalStatus !== null && (
                <>
                  <Text style={styles.inputLabel}>Adjustment (±)</Text>
                  <TextInput
                    testID="log-adjustment-input"
                    style={styles.input}
                    placeholder="+0.00 or -0.00"
                    placeholderTextColor="#666"
                    value={modalAdjustment}
                    onChangeText={setModalAdjustment}
                    keyboardType="numbers-and-punctuation"
                  />
                </>
              )}
              <TextInput
                testID="log-notes-input"
                style={styles.input}
                placeholder="Notes (optional)"
                placeholderTextColor="#666"
                value={modalNotes}
                onChangeText={setModalNotes}
              />
              <View style={styles.modalBtns}>
                <TouchableOpacity testID="cancel-log-btn" style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="save-log-btn" style={[styles.saveBtn, { backgroundColor: accent }]} onPress={saveLog}>
                  <Text style={styles.saveBtnText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { padding: 8 },
  navText: { color: Colors.text.primary, fontSize: 24, fontWeight: '300' },
  monthLabel: { color: Colors.text.primary, fontSize: 16, fontWeight: '700' },
  dowRow: { flexDirection: 'row' },
  dowText: { flex: 1, textAlign: 'center', color: Colors.text.tertiary, fontSize: 11, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center',
    borderRadius: 8, padding: 2,
  },
  todayCell: { backgroundColor: 'rgba(255,255,255,0.08)' },
  dayNum: { color: Colors.text.secondary, fontSize: 12, fontWeight: '500' },
  statusDot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
  dayAmt: { fontSize: 7, fontWeight: '700', marginTop: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: Colors.text.tertiary, fontSize: 11 },
  auditTitle: { color: Colors.text.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginTop: 8 },
  emptyText: { color: Colors.text.tertiary, fontSize: 13 },
  auditRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border.subtle },
  auditDot: { width: 6, height: 6, borderRadius: 3, marginTop: 5 },
  auditContent: { flex: 1 },
  auditAction: { color: Colors.text.primary, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  auditDetails: { color: Colors.text.secondary, fontSize: 12, marginTop: 1 },
  auditTime: { color: Colors.text.tertiary, fontSize: 10 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: '#121212', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 12 },
  modalTitle: { color: Colors.text.primary, fontSize: 16, fontWeight: '700' },
  statusLabel: { color: Colors.text.secondary, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8 },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1.5, borderColor: '#444' },
  statusBtnActive: { borderWidth: 2 },
  statusBtnText: { fontSize: 13, fontWeight: '700' },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: '#fff',
    fontSize: 15, borderWidth: 1, borderColor: Colors.border.base,
  },
  inputLabel: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: -6 },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
  cancelBtnText: { color: Colors.text.secondary, fontWeight: '600' },
  saveBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  saveBtnText: { color: '#000', fontWeight: '700' },
  bulkBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  bulkBtnText: { fontSize: 11, fontWeight: '700' },
  bulkDesc: { color: Colors.text.tertiary, fontSize: 12, lineHeight: 17, marginBottom: 4 },
});
