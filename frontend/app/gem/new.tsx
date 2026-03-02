import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, StyleSheet, SafeAreaView,
  ActivityIndicator, Alert
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../../store/AppContext';
import { getGem, getGems, createDraftGem, editGem, Gem } from '../../services/database';
import { THEMES } from '../../constants/Themes';
import { useThemeColors } from '../../hooks/useThemeColors';

const FREQS = ['daily', 'weekly', 'monthly'] as const;
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_AMOUNT = 1000000000; // 1 Billion cap

export default function NewGemScreen() {
  const colors = useThemeColors();
  const { houseId, gemId } = useLocalSearchParams<{ houseId: string; gemId: string }>();
  const router = useRouter();
  const { wallet, refreshWallet, refreshGems } = useApp();

  const isEdit = !!gemId;
  const [existingGem, setExistingGem] = useState<Gem | null>(null);
  const [nextGemIndex, setNextGemIndex] = useState<number>(1);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'monthly' | 'select_days'>('monthly');
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const houseIdNum = Number(houseId);

  const toggleDay = (idx: number) => {
    setSelectedDays(prev =>
      prev.includes(idx) ? prev.filter(d => d !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  // Calculate next available gem index (smallest available 1-50)
  const calculateNextGemIndex = useCallback(async (hId: number) => {
    const gems = await getGems(hId);
    const usedIndexes = gems.map(g => g.gem_index);
    for (let i = 1; i <= 50; i++) {
      if (!usedIndexes.includes(i)) {
        setNextGemIndex(i);
        return;
      }
    }
    setNextGemIndex(gems.length + 1);
  }, []);

  useEffect(() => {
    if (isEdit && gemId) {
      getGem(Number(gemId)).then(g => {
        if (g) {
          setExistingGem(g);
          setName(g.name);
          setDescription(g.description);
          setAmount(String(g.amount));
          setFrequency(g.frequency);
          if (g.frequency === 'select_days' && g.frequency_details) {
            setSelectedDays(g.frequency_details.split(',').map(Number).filter(d => !isNaN(d)));
          }
          setStartDate(g.start_date || new Date().toISOString().split('T')[0]);
          setNotes(g.notes);
          setNextGemIndex(g.gem_index);
        }
      });
    } else if (houseIdNum) {
      calculateNextGemIndex(houseIdNum);
    }
  }, [isEdit, gemId, houseIdNum, calculateNextGemIndex]);

  const availableThemeIndex = isEdit && existingGem ? (existingGem.house_id % THEMES.length) : (houseIdNum % THEMES.length);
  const theme = THEMES[availableThemeIndex] ?? THEMES[0];

  // Handle amount change with cap
  const handleAmountChange = (text: string) => {
    // Remove non-numeric characters except decimal point
    const cleaned = text.replace(/[^0-9.]/g, '');
    const num = parseFloat(cleaned) || 0;
    if (num > MAX_AMOUNT) {
      setAmount(String(MAX_AMOUNT));
      Alert.alert('Amount Limit', `Maximum amount is ₹${MAX_AMOUNT.toLocaleString('en-IN')} (1 Billion).`);
    } else {
      setAmount(cleaned);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { Alert.alert('Required', 'Gem name is required.'); return; }
    const amountNum = Math.min(parseFloat(amount) || 0, MAX_AMOUNT);

    setSaving(true);
    try {
      if (isEdit && gemId) {
        const freqDetails = frequency === 'select_days' ? selectedDays.join(',') : '';
        const result = await editGem(Number(gemId), name.trim(), description, amountNum, frequency, freqDetails, startDate, notes);
        if (!result.success) { Alert.alert('Not Enough Bars', result.error); return; }
        if (existingGem) await refreshGems(existingGem.house_id);
        await refreshWallet();
        router.back();
      } else {
        if (wallet.balance < 1) {
          Alert.alert('No Bars', 'You need at least 1 Bar to create a Gem. Purchase more in the Wallet tab.');
          return;
        }
        const freqDetails = frequency === 'select_days' ? selectedDays.join(',') : '';
        const result = await createDraftGem(houseIdNum, name.trim(), description, amountNum, frequency, freqDetails, startDate, notes);
        if (!result.gem) { Alert.alert('Error', result.error || 'Failed to create gem.'); return; }
        await refreshGems(houseIdNum);
        await refreshWallet();
        router.back();
      }
    } finally { setSaving(false); }
  };

  const barCost = isEdit ? 'Edit costs 1 Bar' : 'Creating reserves 1 Bar';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* Header */}
        <LinearGradient colors={[theme.gradientStart, theme.gradientEnd]} style={styles.header}>
          <TouchableOpacity testID="gem-form-cancel" onPress={() => router.back()} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          {/* Gem Index Badge */}
          <View style={styles.gemIndexBadge}>
            <Text style={[styles.gemIndexText, { color: theme.accent }]}>
              Gem #{String(nextGemIndex).padStart(2, '0')}
            </Text>
          </View>
          <Text style={styles.headerTitle}>{isEdit ? 'Edit Gem' : 'New Gem Draft'}</Text>
          <View style={styles.barCostBadge}>
            <Text style={[styles.barCostText, { color: theme.accent }]}>{barCost}</Text>
          </View>
        </LinearGradient>

        <ScrollView style={styles.form} contentContainerStyle={styles.formInner} keyboardShouldPersistTaps="handled">
          {/* Bar warning */}
          {wallet.balance === 0 && !isEdit && (
            <View style={[styles.warningBanner, { borderColor: colors.status.error }]} testID="no-bars-warning">
              <Text style={[styles.warningText, { color: colors.status.error }]}>⚠ No Bars available. Go to Wallet to purchase.</Text>
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>Gem Name *</Text>
            <TextInput
              testID="gem-name-input"
              style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder="e.g. Monthly Rent"
              placeholderTextColor={colors.text.tertiary}
              value={name}
              onChangeText={setName}
              maxLength={30}
            />
            <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{name.length}/30</Text>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>Description</Text>
            <TextInput
              testID="gem-desc-input"
              style={[styles.input, styles.textAreaSmall, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder="Brief description"
              placeholderTextColor={colors.text.tertiary}
              value={description}
              onChangeText={setDescription}
              maxLength={150}
              multiline
              numberOfLines={2}
            />
            <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{description.length}/150</Text>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>Amount (₹) — Max ₹1,00,00,00,000</Text>
            <TextInput
              testID="gem-amount-input"
              style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder="0.00"
              placeholderTextColor={colors.text.tertiary}
              value={amount}
              onChangeText={handleAmountChange}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>Frequency</Text>
            <View style={styles.freqRow}>
              {FREQS.map(f => (
                <TouchableOpacity
                  key={f}
                  testID={`freq-${f}`}
                  style={[styles.freqBtn, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }, frequency === f && { backgroundColor: theme.accent }]}
                  onPress={() => setFrequency(f)}
                >
                  <Text style={[styles.freqText, { color: colors.text.secondary }, frequency === f && { color: '#000' }]}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              testID="freq-select_days"
              style={[styles.freqBtnWide, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }, frequency === 'select_days' && { backgroundColor: theme.accent }]}
              onPress={() => setFrequency('select_days')}
            >
              <Text style={[styles.freqText, { color: colors.text.secondary }, frequency === 'select_days' && { color: '#000' }]}>
                Select Days
              </Text>
            </TouchableOpacity>
          </View>

          {/* Weekday picker (visible only for Select Days) */}
          {frequency === 'select_days' && (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.text.secondary }]}>Scheduled Days</Text>
              <View style={styles.dayRow}>
                {DAY_LABELS.map((label, idx) => (
                  <TouchableOpacity
                    key={idx}
                    testID={`day-${label}`}
                    style={[styles.dayBtn, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }, selectedDays.includes(idx) && { backgroundColor: theme.accent }]}
                    onPress={() => toggleDay(idx)}
                  >
                    <Text style={[styles.dayText, { color: colors.text.secondary }, selectedDays.includes(idx) && { color: '#000' }]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {selectedDays.length === 0 && (
                <Text style={[styles.dayHint, { color: colors.text.tertiary }]}>Tap days above to set your logging schedule.</Text>
              )}
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>Start Date</Text>
            <TextInput
              testID="gem-startdate-input"
              style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.text.tertiary}
              value={startDate}
              onChangeText={setStartDate}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>Notes</Text>
            <TextInput
              testID="gem-notes-input"
              style={[styles.input, styles.textArea, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder="Any additional notes..."
              placeholderTextColor={colors.text.tertiary}
              value={notes}
              onChangeText={setNotes}
              maxLength={200}
              multiline
              numberOfLines={3}
            />
            <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{notes.length}/200</Text>
          </View>

          <TouchableOpacity
            testID="save-gem-btn"
            style={[styles.saveBtn, { backgroundColor: theme.accent }]}
            onPress={handleSave}
            disabled={saving || (wallet.balance < 1 && !isEdit)}
          >
            {saving ? <ActivityIndicator color="#000" /> : (
              <Text style={styles.saveBtnText}>
                {isEdit ? 'Save Changes (1 Bar)' : 'Create Draft (1 Bar)'}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, gap: 4 },
  cancelBtn: { alignSelf: 'flex-start' },
  cancelText: { color: 'rgba(255,255,255,0.6)', fontSize: 14 },
  gemIndexBadge: { 
    alignSelf: 'flex-start', 
    backgroundColor: 'rgba(0,0,0,0.3)', 
    paddingVertical: 4, 
    paddingHorizontal: 12, 
    borderRadius: 8,
    marginTop: 4,
  },
  gemIndexText: { fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
  headerTitle: { color: '#fff', fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  barCostBadge: {},
  barCostText: { fontSize: 12, fontWeight: '600' },
  form: { flex: 1 },
  formInner: { padding: 20, gap: 16, paddingBottom: 40 },
  warningBanner: { backgroundColor: 'rgba(239,68,68,0.15)', borderRadius: 10, padding: 12, borderWidth: 1 },
  warningText: { fontSize: 13 },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  input: {
    borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    fontSize: 15, borderWidth: 1,
  },
  textArea: { height: 80, textAlignVertical: 'top' },
  textAreaSmall: { height: 60, textAlignVertical: 'top' },
  charCounter: { fontSize: 11, textAlign: 'right', marginTop: 2 },
  freqRow: { flexDirection: 'row', gap: 10 },
  freqBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center',
    borderWidth: 1,
  },
  freqBtnWide: {
    paddingVertical: 12, borderRadius: 10, alignItems: 'center',
    borderWidth: 1,
    marginTop: 8,
  },
  freqText: { fontSize: 13, fontWeight: '600' },
  dayRow: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  dayBtn: {
    flex: 1, minWidth: 40, paddingVertical: 10, borderRadius: 8, alignItems: 'center',
    borderWidth: 1,
  },
  dayText: { fontSize: 11, fontWeight: '700' },
  dayHint: { fontSize: 11, marginTop: 4 },
  saveBtn: { borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 8 },
  saveBtnText: { color: '#000', fontWeight: '800', fontSize: 15 },
});
