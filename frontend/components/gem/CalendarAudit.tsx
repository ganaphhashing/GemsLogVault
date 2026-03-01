import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, Modal, TextInput, KeyboardAvoidingView,
  Platform, ScrollView, StyleSheet, Alert, ActivityIndicator
} from 'react-native';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay } from 'date-fns';
import { Colors } from '../../constants/Colors';
import { getLogsForRange, getAudit, upsertGemLog, AuditEntry, GemLog } from '../../services/database';

interface Props {
  gemId: number;
  accent: string;
  gemFrequency?: string;
  gemFrequencyDetails?: string;
  defaultAmount?: number;
}

function padStart(n: number) { return String(n).padStart(2, '0'); }

export default function CalendarAudit({ gemId, accent, gemFrequency, gemFrequencyDetails, defaultAmount }: Props) {
  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(today);
  const [logs, setLogs] = useState<GemLog[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalAmount, setModalAmount] = useState('');
  const [modalNotes, setModalNotes] = useState('');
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

  const logMap: Record<string, number> = {};
  for (const l of logs) logMap[l.log_date] = l.amount;

  const days = eachDayOfInterval({ start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) });
  const firstDow = getDay(days[0]); // 0=Sun

  const openDay = (date: string) => {
    const existing = logs.find(l => l.log_date === date);
    setSelectedDate(date);
    setModalAmount(existing ? String(existing.amount) : '');
    setModalNotes(existing?.notes ?? '');
    setModalVisible(true);
  };

  const saveLog = async () => {
    if (!selectedDate) return;
    const amount = parseFloat(modalAmount) || 0;
    await upsertGemLog(gemId, selectedDate, amount, modalNotes);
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
        // For select_days, skip days not in schedule
        if (scheduledDayNums && !scheduledDayNums.includes(day.getDay())) continue;
        if (!loggedDates.has(dateStr)) {
          await upsertGemLog(gemId, dateStr, amount, 'Bulk fill');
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
          const hasLog = logMap[dateStr] !== undefined;
          const amt = logMap[dateStr];
          return (
            <TouchableOpacity
              key={dateStr}
              testID={`day-${dateStr}`}
              style={[
                styles.dayCell,
                isToday(d) && styles.todayCell,
                hasLog && { borderColor: accent, borderWidth: 1.5 },
              ]}
              onPress={() => openDay(dateStr)}
            >
              <Text style={[styles.dayNum, isToday(d) && { color: accent }]}>
                {d.getDate()}
              </Text>
              {hasLog && (
                <Text style={[styles.dayAmt, { color: accent }]} numberOfLines={1}>
                  ₹{amt >= 1000 ? `${(amt / 1000).toFixed(1)}k` : amt}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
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
              {new Date(entry.timestamp).toLocaleDateString('en-IN')}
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
              <TextInput
                testID="bulk-start-input"
                style={styles.input}
                placeholder="Start Date (YYYY-MM-DD)"
                placeholderTextColor={Colors.text.tertiary}
                value={bulkStartDate}
                onChangeText={setBulkStartDate}
              />
              <TextInput
                testID="bulk-end-input"
                style={styles.input}
                placeholder="End Date (YYYY-MM-DD)"
                placeholderTextColor={Colors.text.tertiary}
                value={bulkEndDate}
                onChangeText={setBulkEndDate}
              />
              <TextInput
                testID="bulk-amount-input"
                style={styles.input}
                placeholder="Amount per day (₹)"
                placeholderTextColor={Colors.text.tertiary}
                value={bulkAmount}
                onChangeText={setBulkAmount}
                keyboardType="numeric"
              />
              <View style={styles.modalBtns}>
                <TouchableOpacity testID="cancel-bulk-btn" style={styles.cancelBtn} onPress={() => setShowBulkFill(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="confirm-bulk-btn"
                  style={[styles.saveBtn, { backgroundColor: accent }]}
                  onPress={handleBulkFill}
                  disabled={bulkFilling}
                >
                  {bulkFilling
                    ? <ActivityIndicator color="#000" />
                    : <Text style={styles.saveBtnText}>Fill</Text>
                  }
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Log Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>{selectedDate}</Text>
              <TextInput
                testID="log-amount-input"
                style={styles.input}
                placeholder="Amount (₹)"
                placeholderTextColor={Colors.text.tertiary}
                value={modalAmount}
                onChangeText={setModalAmount}
                keyboardType="numeric"
              />
              <TextInput
                testID="log-notes-input"
                style={styles.input}
                placeholder="Notes (optional)"
                placeholderTextColor={Colors.text.tertiary}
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
  dayAmt: { fontSize: 8, fontWeight: '700', marginTop: 1 },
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
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: '#fff',
    fontSize: 15, borderWidth: 1, borderColor: Colors.border.base,
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
  cancelBtnText: { color: Colors.text.secondary, fontWeight: '600' },
  saveBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  saveBtnText: { color: '#000', fontWeight: '700' },
  bulkBtn: {
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5,
  },
  bulkBtnText: { fontSize: 11, fontWeight: '700' },
  bulkDesc: { color: Colors.text.tertiary, fontSize: 12, lineHeight: 17, marginBottom: 4 },
});
