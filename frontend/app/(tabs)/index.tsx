import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, ScrollView, Modal,
  TextInput, KeyboardAvoidingView, Platform, ActivityIndicator,
  Alert, StyleSheet, SafeAreaView, Animated
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { format } from 'date-fns';
import { useApp } from '../../store/AppContext';
import GradientCard from '../../components/ui/GradientCard';
import BarMeter from '../../components/ui/BarMeter';
import EmptyHouseIcon from '../../components/ui/EmptyHouseIcon';
import { THEMES } from '../../constants/Themes';
import { useThemeColors } from '../../hooks/useThemeColors';
import { Gem, House, getGems, upsertGemLog, getPeriodLogStatus, deleteGemLogForDate, getLastLogDates } from '../../services/database';
import { exportAllHousesPDF } from '../../services/pdfExport';
import { isGemOverdue } from '../../utils/overdueUtils';
import { getPeriodBounds, getNextPeriodStart, getDueSinceLabel, getNextDueLabel } from '../../utils/periodUtils';
import { scheduleNextOccurrence } from '../../services/alarmService';

function GemCard({
  gem, themeIndex, onPress, periodStatus, onCycle, isOverdue, colors, router,
}: {
  gem: Gem; themeIndex: number; onPress: () => void;
  periodStatus: 'completed' | 'missed' | null;
  onCycle: (gem: Gem) => void;
  isOverdue: boolean; colors: ReturnType<typeof useThemeColors>;
  router: ReturnType<typeof useRouter>;
}) {
  const theme = THEMES[themeIndex] ?? THEMES[0];
  const scale = useRef(new Animated.Value(1)).current;
  const checkTimer = useRef<ReturnType<typeof setTimeout>>();
  const penTimer = useRef<ReturnType<typeof setTimeout>>();
  const longPressJustFired = useRef(false);

  // Tri-state checkbox: long-press (1s) to advance state
  const handleCheckPressIn = (e: any) => {
    e.stopPropagation?.();
    checkTimer.current = setTimeout(() => {
      longPressJustFired.current = true; // Set flag so outer card onPress is blocked
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      Animated.sequence([
        Animated.spring(scale, { toValue: 1.05, useNativeDriver: true, speed: 60 }),
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 40 }),
      ]).start();
      onCycle(gem);
    }, 1000);
  };
  const handleCheckPressOut = (e: any) => {
    e.stopPropagation?.();
    if (checkTimer.current) clearTimeout(checkTimer.current);
    // Reset flag shortly after pressOut — click event (web) fires before this timeout,
    // so the outer card onPress is still blocked for that click, then cleared for next interaction.
    setTimeout(() => { longPressJustFired.current = false; }, 100);
  };

  // Pen icon: long-press (1s) opens calendar log tab
  const handlePenPressIn = (e: any) => {
    e.stopPropagation?.();
    penTimer.current = setTimeout(() => {
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push(`/gem/${gem.id}?tab=log`);
    }, 1000);
  };
  const handlePenPressOut = (e: any) => {
    e.stopPropagation?.();
    if (penTimer.current) clearTimeout(penTimer.current);
  };

  // Due indicator text
  const period = getPeriodBounds(gem);
  const dueLabel = (() => {
    if (gem.status !== 'active') return gem.status.toUpperCase();
    if (!gem.is_frequency_on) return 'No Freq';
    if (periodStatus === 'completed' || periodStatus === 'missed') {
      return `Next: ${getNextDueLabel(getNextPeriodStart(gem))}`;
    }
    return `Due: ${getDueSinceLabel(period.start)}`;
  })();

  const dueColor = (() => {
    if (gem.status !== 'active') return colors.status.stopped;
    if (periodStatus === 'completed') return colors.status.active;
    if (periodStatus === 'missed') return colors.status.error;
    if (isOverdue) return colors.status.error;
    return colors.text.tertiary;
  })();

  // Checkbox visual
  const checkBg = periodStatus === 'completed' ? '#10B981' : periodStatus === 'missed' ? '#EF4444' : 'transparent';
  const checkBorder = periodStatus === 'completed' ? '#10B981' : periodStatus === 'missed' ? '#EF4444' : 'rgba(255,255,255,0.35)';
  const checkSymbol = periodStatus === 'completed' ? '✓' : periodStatus === 'missed' ? '✕' : '';

  // Frequency display
  const freqLabel = (() => {
    if (gem.frequency_type) {
      const ftMap: Record<string, string> = {
        day: 'daily', week: 'weekly', fortnight: 'fortnightly', month: 'monthly',
        quarter: 'quarterly', 'half-year': 'bi-annual', year: 'yearly',
        'two-years': '2-yearly', custom: `${gem.custom_interval_days ?? 14}d`,
      };
      return ftMap[gem.frequency_type] ?? gem.frequency_type;
    }
    return gem.frequency === 'select_days' && gem.frequency_details
      ? gem.frequency_details.split(',').map((d: string) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(d)]).filter(Boolean).join(', ')
      : gem.frequency;
  })();

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity testID={`gem-card-${gem.id}`} onPress={() => { if (!longPressJustFired.current) onPress(); }} activeOpacity={0.85}>
        <GradientCard themeIndex={themeIndex} style={styles.gemCard}>
          <View style={styles.gemCardInner}>
            {/* Top row: index + due indicator */}
            <View style={styles.gemCardTop}>
              <View style={styles.gemIndexContainer}>
                <Text style={[styles.gemIndex, { color: theme.accent }]}>
                  #{String(gem.gem_index).padStart(2, '0')}
                </Text>
                {isOverdue && periodStatus === null && (
                  <View style={[styles.overdueBadge, { backgroundColor: colors.status.error }]}>
                    <Text style={styles.overdueBadgeText}>!</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.dueLabel, { color: dueColor }]}>{dueLabel}</Text>
            </View>

            {/* Gem name */}
            <Text style={[styles.gemName, { color: theme.textLight }]} numberOfLines={1} ellipsizeMode="tail">{gem.name}</Text>

            {/* Bottom row: amount + pen icon + checkbox */}
            <View style={styles.gemBottom}>
              <View style={styles.priceRow}>
                <Text style={[styles.gemAmount, { color: theme.accent }]}>
                  ₹{gem.amount.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                  <Text style={styles.gemFreq}> / {freqLabel}</Text>
                </Text>
                {/* Pen icon: long-press 1s to open log/calendar */}
                {gem.status === 'active' && (
                  <TouchableOpacity
                    testID={`pen-icon-${gem.id}`}
                    onPressIn={handlePenPressIn}
                    onPressOut={handlePenPressOut}
                    hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                    style={styles.penBtn}
                  >
                    <Feather name="edit-2" size={14} color={theme.accent + 'BB'} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Tri-state checkbox */}
              {gem.status === 'active' && gem.is_frequency_on !== 0 && (
                <TouchableOpacity
                  testID={`checkbox-${gem.id}`}
                  onPressIn={handleCheckPressIn}
                  onPressOut={handleCheckPressOut}
                  style={[styles.triCheckbox, { backgroundColor: checkBg, borderColor: checkBorder }]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.triCheckSymbol}>{checkSymbol}</Text>
                </TouchableOpacity>
              )}
            </View>

            {gem.legacy_balance > 0 && (
              <Text style={[styles.legacyBadge, { color: colors.text.tertiary }]}>
                Legacy ₹{gem.legacy_balance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </Text>
            )}
          </View>
        </GradientCard>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function HouseDashboard() {
  const router = useRouter();
  const colors = useThemeColors();
  const { wallet, houses, gems, selectedHouseId, dbIntegrity, loading,
    setSelectedHouse, createHouseAction, updateHouseAction, deleteHouseAction, refreshGems, refreshHouses } = useApp();
  const [localGems, setLocalGems] = useState<Gem[]>([]);
  const [periodStatuses, setPeriodStatuses] = useState<Record<number, 'completed' | 'missed' | null>>({});
  const [lastLogDates, setLastLogDates] = useState<Record<number, string | null>>({});
  const [searchQuery, setSearchQuery] = useState('');
  
  // New House Modal
  const [showAddHouse, setShowAddHouse] = useState(false);
  const [houseName, setHouseName] = useState('');
  const [houseDescription, setHouseDescription] = useState('');
  const [houseTheme, setHouseTheme] = useState(0);
  const [creating, setCreating] = useState(false);
  
  // House Info Modal
  const [showHouseInfo, setShowHouseInfo] = useState(false);
  const [infoHouse, setInfoHouse] = useState<House | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTheme, setEditTheme] = useState(0);
  const [saving, setSaving] = useState(false);
  
  const [exportingAll, setExportingAll] = useState(false);

  const loadHouseData = useCallback(async (houseId: number) => {
    const g = await getGems(houseId);
    setLocalGems(g);
    const activeGems = g.filter(gem => gem.status === 'active');
    // Load period statuses in parallel
    const statusEntries = await Promise.all(
      activeGems.map(async (gem) => {
        if (!gem.is_frequency_on) return [gem.id, null] as const;
        const period = getPeriodBounds(gem);
        const status = await getPeriodLogStatus(gem.id, period.start, period.end);
        return [gem.id, status] as const;
      })
    );
    const statuses: Record<number, 'completed' | 'missed' | null> = {};
    for (const [id, s] of statusEntries) statuses[id] = s;
    setPeriodStatuses(statuses);
    const activeIds = activeGems.map(gem => gem.id);
    const dates = await getLastLogDates(activeIds);
    setLastLogDates(dates);
  }, []);

  useEffect(() => {
    if (selectedHouseId) {
      loadHouseData(selectedHouseId);
    } else {
      setLocalGems([]);
      setPeriodStatuses({});
    }
  }, [selectedHouseId, gems]);

  const handleCheckboxCycle = useCallback(async (gem: Gem) => {
    const current = periodStatuses[gem.id] ?? null;
    const next: 'completed' | 'missed' | null =
      current === null ? 'completed' : current === 'completed' ? 'missed' : null;

    // Optimistic UI update
    setPeriodStatuses(prev => ({ ...prev, [gem.id]: next }));
    const period = getPeriodBounds(gem);

    if (next === 'completed') {
      await upsertGemLog(gem.id, period.start, gem.amount, 'Marked done', 'completed');
      const today = new Date().toISOString().split('T')[0];
      setLastLogDates(prev => ({ ...prev, [gem.id]: today }));
      if (gem.is_alarm_on) scheduleNextOccurrence(gem);
    } else if (next === 'missed') {
      await upsertGemLog(gem.id, period.start, 0, 'Marked missed', 'missed');
      if (gem.is_alarm_on) scheduleNextOccurrence(gem);
    } else {
      // Clear → delete the log for this period
      await deleteGemLogForDate(gem.id, period.start);
    }
  }, [periodStatuses]);

  const handleExportAll = async () => {
    setExportingAll(true);
    try {
      const result = await exportAllHousesPDF();
      Alert.alert(result.success ? '✓ Export Complete' : 'Export Failed', result.message);
    } catch (e: any) {
      Alert.alert('Export Failed', e.message || 'Could not generate PDF.');
    } finally {
      setExportingAll(false);
    }
  };

  const handleSelectHouse = useCallback((id: number) => {
    setSelectedHouse(id);
    loadHouseData(id);
    setSearchQuery('');
  }, [setSelectedHouse, loadHouseData]);

  const filteredGems = searchQuery.trim()
    ? localGems.filter(g => g.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : localGems;

  const handleAddHouse = async () => {
    if (!houseName.trim()) return;
    setCreating(true);
    try {
      const h = await createHouseAction(houseName.trim(), houseTheme, houseDescription.trim());
      if (!h) { Alert.alert('Error', 'Maximum 15 houses reached.'); }
      else { setShowAddHouse(false); setHouseName(''); setHouseDescription(''); setHouseTheme(0); }
    } finally { setCreating(false); }
  };

  const handleDeleteHouse = () => {
    if (!selectedHouseId) return;
    Alert.alert('Delete House', 'This house must be empty. Continue?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        const result = await deleteHouseAction(selectedHouseId);
        if (!result.success) Alert.alert('Cannot Delete', result.message);
      }},
    ]);
  };

  const openHouseInfo = (house: House) => {
    setInfoHouse(house);
    setEditName(house.name);
    setEditDescription(house.description || '');
    setEditTheme(house.theme_index);
    setEditMode(false);
    setShowHouseInfo(true);
  };

  const handleSaveHouseEdit = async () => {
    if (!infoHouse || !editName.trim()) return;
    setSaving(true);
    try {
      await updateHouseAction(infoHouse.id, editName.trim(), editTheme, editDescription.trim());
      await refreshHouses();
      setInfoHouse({ ...infoHouse, name: editName.trim(), description: editDescription.trim(), theme_index: editTheme });
      setEditMode(false);
    } finally {
      setSaving(false);
    }
  };

  const selectedHouse = houses.find(h => h.id === selectedHouseId);

  // Calculate next available house ID (smallest available index)
  const getNextHouseId = useCallback(() => {
    const ids = houses.map(h => h.id);
    for (let i = 1; i <= 15; i++) {
      if (!ids.includes(i)) return i;
    }
    return houses.length + 1;
  }, [houses]);

  // Dynamic styles based on theme
  const dynamicStyles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg.primary },
    loadingContainer: { flex: 1, backgroundColor: colors.bg.primary, alignItems: 'center', justifyContent: 'center', gap: 12 },
    loadingText: { color: colors.text.secondary, fontSize: 14 },
    appTitle: { color: colors.text.primary, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
    integrityWarning: { color: colors.status.warning, fontSize: 11, marginTop: 2 },
    houseTabName: { color: colors.text.primary, fontSize: 13, fontWeight: '700', marginTop: 2, maxWidth: 80 },
    addHouseTab: {
      width: 64, height: 64, borderRadius: 12, backgroundColor: colors.bg.card,
      borderWidth: 1, borderColor: colors.border.subtle, alignItems: 'center', justifyContent: 'center',
      borderStyle: 'dashed',
    },
    addHouseText: { color: colors.text.secondary, fontSize: 22, lineHeight: 26 },
    addHouseLabel: { color: colors.text.tertiary, fontSize: 10, fontWeight: '600' },
    houseBar: {
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      paddingHorizontal: 20, paddingVertical: 8,
      borderBottomWidth: 1, borderBottomColor: colors.border.subtle,
    },
    houseBarTitle: { color: colors.text.primary, fontSize: 14, fontWeight: '700' },
    houseBarCount: { color: colors.text.tertiary, fontSize: 12, fontWeight: '400' },
    houseBarBtn: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.bg.card },
    houseBarBtnText: { color: colors.text.secondary, fontSize: 12, fontWeight: '600' },
    houseBarBtnDanger: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.status.error + '18' },
    houseBarBtnDangerText: { color: colors.status.error, fontSize: 12, fontWeight: '600' },
    searchRow: {
      flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 8, marginBottom: 4,
      backgroundColor: colors.bg.card, borderRadius: 12,
      borderWidth: 1, borderColor: colors.border.subtle,
      paddingHorizontal: 12,
    },
    searchInput: { flex: 1, paddingVertical: 10, color: colors.text.primary, fontSize: 14 },
    searchCount: { color: colors.text.tertiary, fontSize: 12, paddingLeft: 8 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 40 },
    emptyTitle: { color: colors.text.primary, fontSize: 20, fontWeight: '700' },
    emptyText: { color: colors.text.secondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
    emptyBtn: { marginTop: 12, backgroundColor: colors.bar.fill, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 12 },
    emptyBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
    emptyGems: { alignItems: 'center', paddingTop: 60, gap: 8 },
    emptyGemEmoji: { fontSize: 40 },
    emptyGemText: { color: colors.text.secondary, fontSize: 14 },
    modalBg: { flex: 1, backgroundColor: colors.bg.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalBox: { backgroundColor: colors.bg.tertiary, borderRadius: 20, padding: 24, gap: 14, width: '100%', maxWidth: 500 },
    modalTitle: { color: colors.text.primary, fontSize: 18, fontWeight: '800' },
    input: {
      backgroundColor: colors.bg.card, borderRadius: 12,
      paddingHorizontal: 16, paddingVertical: 14, color: colors.text.primary,
      fontSize: 16, borderWidth: 1, borderColor: colors.border.base,
    },
    themeLabel: { color: colors.text.secondary, fontSize: 13, fontWeight: '600' },
    cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: colors.bg.card, alignItems: 'center' },
    cancelBtnText: { color: colors.text.secondary, fontWeight: '600', fontSize: 15 },
    exportAllBtn: {
      width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.bg.card,
    },
    infoIconBtn: {
      width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border.subtle,
    },
    infoIconText: { color: colors.text.secondary, fontSize: 12, fontWeight: '600' },
    infoModalContent: { gap: 16 },
    infoLabel: { color: colors.text.tertiary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 },
    infoValue: { color: colors.text.primary, fontSize: 16, fontWeight: '500', marginTop: 4 },
    infoDescription: { color: colors.text.secondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
    editBtn: { paddingVertical: 12, borderRadius: 10, backgroundColor: colors.bg.card, alignItems: 'center' },
    editBtnText: { color: colors.text.primary, fontWeight: '600', fontSize: 14 },
  });

  if (loading) {
    return (
      <View style={dynamicStyles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.bar.fill} />
        <Text style={dynamicStyles.loadingText}>Opening Vault...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={dynamicStyles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={dynamicStyles.appTitle}>GemsLogVault</Text>
          {!dbIntegrity && (
            <Text style={dynamicStyles.integrityWarning}>⚠ Integrity Warning</Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {houses.length > 0 && (
            <TouchableOpacity
              testID="export-all-btn"
              onPress={handleExportAll}
              disabled={exportingAll}
              style={dynamicStyles.exportAllBtn}
            >
              {exportingAll
                ? <ActivityIndicator size="small" color={colors.bar.fill} />
                : <Text style={styles.exportAllText}>📤</Text>
              }
            </TouchableOpacity>
          )}
          <BarMeter balance={wallet.balance} reserved={wallet.reserved} compact />
        </View>
      </View>

      {/* House Tabs */}
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={true} 
        style={styles.houseTabs} 
        contentContainerStyle={styles.houseTabsContent}
        indicatorStyle="white"
      >
        {houses.map(h => {
          const theme = THEMES[h.theme_index] ?? THEMES[0];
          const isSelected = h.id === selectedHouseId;
          return (
            <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TouchableOpacity
                testID={`house-tab-${h.id}`}
                onPress={() => handleSelectHouse(h.id)}
                style={[styles.houseTab, isSelected && { borderColor: theme.accent }]}
              >
                <LinearGradient
                  colors={isSelected ? [theme.gradientStart, theme.gradientEnd] : [colors.bg.card, colors.bg.secondary]}
                  style={styles.houseTabGrad}
                >
                  <View style={styles.houseTabHeader}>
                    <Text style={styles.houseTabNum}>#{String(h.id).padStart(2, '0')}</Text>
                    <TouchableOpacity
                      testID={`house-info-${h.id}`}
                      style={[dynamicStyles.infoIconBtn, styles.infoIconFixed]}
                      onPress={() => openHouseInfo(h)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={dynamicStyles.infoIconText}>i</Text>
                    </TouchableOpacity>
                  </View>
                  <Text 
                    style={[dynamicStyles.houseTabName, isSelected && { color: theme.accent }]} 
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {h.name}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          );
        })}
        {houses.length < 15 && (
          <TouchableOpacity
            testID="add-house-btn"
            style={dynamicStyles.addHouseTab}
            onPress={() => setShowAddHouse(true)}
          >
            <Text style={dynamicStyles.addHouseText}>+</Text>
            <Text style={dynamicStyles.addHouseLabel}>New</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* House Actions Bar */}
      {selectedHouse && (
        <View style={dynamicStyles.houseBar}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={dynamicStyles.houseBarTitle} numberOfLines={1} ellipsizeMode="tail">
              {selectedHouse.name}
              <Text style={dynamicStyles.houseBarCount}> · {localGems.length}/50 gems</Text>
            </Text>
          </View>
          <View style={styles.houseBarActions}>
            <TouchableOpacity
              testID="view-house-report-btn"
              onPress={() => router.push(`/house/${selectedHouseId}/report`)}
              style={dynamicStyles.houseBarBtn}
            >
              <Text style={dynamicStyles.houseBarBtnText}>Report</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="delete-house-btn" onPress={handleDeleteHouse} style={dynamicStyles.houseBarBtnDanger}>
              <Text style={dynamicStyles.houseBarBtnDangerText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Search Bar */}
      {selectedHouseId && (
        <View style={dynamicStyles.searchRow}>
          <TextInput
            testID="gem-search-input"
            style={dynamicStyles.searchInput}
            placeholder="Search gems..."
            placeholderTextColor={colors.text.tertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <Text style={dynamicStyles.searchCount}>{filteredGems.length}</Text>
          )}
        </View>
      )}

      {/* Gem List or Empty State */}
      {!selectedHouseId ? (
        <View style={dynamicStyles.emptyState}>
          <EmptyHouseIcon size={100} color={colors.text.muted} />
          <Text style={dynamicStyles.emptyTitle}>Your vault is empty</Text>
          <Text style={dynamicStyles.emptyText}>Secure your first House to begin logging.</Text>
          <TouchableOpacity testID="add-first-house-btn" style={dynamicStyles.emptyBtn} onPress={() => setShowAddHouse(true)}>
            <Text style={dynamicStyles.emptyBtnText}>Create House</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          testID="gem-list"
          data={filteredGems}
          keyExtractor={g => String(g.id)}
          contentContainerStyle={styles.gemList}
          ListEmptyComponent={
            <View style={dynamicStyles.emptyGems}>
              <Text style={dynamicStyles.emptyGemEmoji}>{searchQuery ? '🔍' : '💎'}</Text>
              <Text style={dynamicStyles.emptyGemText}>
                {searchQuery ? `No gems match "${searchQuery}"` : 'No Gems in this House yet.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <GemCard
              gem={item}
              themeIndex={selectedHouse?.theme_index ?? 0}
              onPress={() => router.push(`/gem/${item.id}`)}
              periodStatus={periodStatuses[item.id] ?? null}
              onCycle={handleCheckboxCycle}
              isOverdue={isGemOverdue(item, lastLogDates[item.id] ?? null)}
              colors={colors}
              router={router}
            />
          )}
        />
      )}

      {/* FAB */}
      {selectedHouseId && localGems.length < 50 && (
        <TouchableOpacity
          testID="add-gem-fab"
          style={[styles.fab, { backgroundColor: THEMES[selectedHouse?.theme_index ?? 0].accent }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push(`/gem/new?houseId=${selectedHouseId}`);
          }}
        >
          <Text style={styles.fabText}>+ Gem</Text>
        </TouchableOpacity>
      )}

      {/* Add House Modal */}
      <Modal visible={showAddHouse} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={dynamicStyles.modalBg}>
            <View style={dynamicStyles.modalBox}>
              {/* House Index Badge */}
              <View style={styles.houseIndexBadge}>
                <LinearGradient colors={[THEMES[houseTheme].gradientStart, THEMES[houseTheme].gradientEnd]} style={styles.houseIndexGrad}>
                  <Text style={styles.houseIndexText}>House #{String(getNextHouseId()).padStart(2, '0')}</Text>
                </LinearGradient>
              </View>
              <Text style={dynamicStyles.modalTitle}>New House</Text>
              <View>
                <TextInput
                  testID="house-name-input"
                  style={dynamicStyles.input}
                  placeholder="House Name"
                  placeholderTextColor={colors.text.tertiary}
                  value={houseName}
                  onChangeText={setHouseName}
                  maxLength={30}
                  autoFocus
                />
                <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{houseName.length}/30</Text>
              </View>
              <View>
                <TextInput
                  testID="house-description-input"
                  style={[dynamicStyles.input, { minHeight: 80, textAlignVertical: 'top' }]}
                  placeholder="Description (optional)"
                  placeholderTextColor={colors.text.tertiary}
                  value={houseDescription}
                  onChangeText={setHouseDescription}
                  maxLength={150}
                  multiline
                  numberOfLines={3}
                />
                <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{houseDescription.length}/150</Text>
              </View>
              <Text style={dynamicStyles.themeLabel}>Choose Theme</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {THEMES.map(t => (
                    <TouchableOpacity
                      key={t.id}
                      testID={`theme-${t.id}`}
                      onPress={() => setHouseTheme(t.id)}
                      style={[styles.themeChip, houseTheme === t.id && styles.themeChipSelected]}
                    >
                      <LinearGradient colors={[t.gradientStart, t.gradientEnd]} style={styles.themeChipGrad}>
                        <Text style={styles.themeChipText}>{t.name}</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
              <View style={styles.modalBtns}>
                <TouchableOpacity testID="cancel-house-btn" style={dynamicStyles.cancelBtn} onPress={() => setShowAddHouse(false)}>
                  <Text style={dynamicStyles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="create-house-btn"
                  style={[styles.confirmBtn, { backgroundColor: THEMES[houseTheme].accent }]}
                  onPress={handleAddHouse}
                  disabled={creating}
                >
                  {creating ? <ActivityIndicator color="#000" /> : <Text style={styles.confirmBtnText}>Create</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* House Info Modal */}
      <Modal visible={showHouseInfo} transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: colors.bg.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: colors.bg.tertiary, borderRadius: 20, padding: 20, width: '100%', maxWidth: 500 }} onStartShouldSetResponder={() => true}>
              {infoHouse && (
                <>
                  {/* House Index Badge */}
                  <View style={styles.houseIndexBadge}>
                    <LinearGradient 
                      colors={[THEMES[editMode ? editTheme : infoHouse.theme_index].gradientStart, THEMES[editMode ? editTheme : infoHouse.theme_index].gradientEnd]} 
                      style={styles.houseIndexGrad}
                    >
                      <Text style={styles.houseIndexText}>House #{String(infoHouse.id).padStart(2, '0')}</Text>
                    </LinearGradient>
                  </View>
                  
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <Text style={dynamicStyles.modalTitle}>
                      {editMode ? 'Edit House' : 'House Info'}
                    </Text>
                    <TouchableOpacity
                      testID="close-house-info-btn"
                      onPress={() => setShowHouseInfo(false)}
                      style={{ padding: 4 }}
                    >
                      <Text style={{ color: colors.text.tertiary, fontSize: 20 }}>×</Text>
                    </TouchableOpacity>
                  </View>

                    {editMode ? (
                      <View style={{ gap: 12 }}>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>Name</Text>
                          <TextInput
                            testID="edit-house-name-input"
                            style={dynamicStyles.input}
                            value={editName}
                            onChangeText={setEditName}
                            placeholder="House Name"
                            placeholderTextColor={colors.text.tertiary}
                            maxLength={30}
                          />
                          <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{editName.length}/30</Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>Description</Text>
                          <TextInput
                            testID="edit-house-description-input"
                            style={[dynamicStyles.input, { minHeight: 50, textAlignVertical: 'top' }]}
                            value={editDescription}
                            onChangeText={setEditDescription}
                            placeholder="Description (optional)"
                            placeholderTextColor={colors.text.tertiary}
                            maxLength={150}
                            multiline
                            numberOfLines={2}
                          />
                          <Text style={[styles.charCounter, { color: colors.text.tertiary }]}>{editDescription.length}/150</Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>Theme</Text>
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              {THEMES.map(t => (
                                <TouchableOpacity
                                  key={t.id}
                                  testID={`edit-theme-${t.id}`}
                                  onPress={() => setEditTheme(t.id)}
                                  style={[styles.themeChip, editTheme === t.id && styles.themeChipSelected]}
                                >
                                  <LinearGradient colors={[t.gradientStart, t.gradientEnd]} style={styles.themeChipGrad}>
                                    <Text style={styles.themeChipText}>{t.name}</Text>
                                  </LinearGradient>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </ScrollView>
                        </View>
                        <View style={styles.modalBtns}>
                          <TouchableOpacity
                            testID="cancel-edit-btn"
                            style={dynamicStyles.cancelBtn}
                            onPress={() => {
                              setEditName(infoHouse.name);
                              setEditDescription(infoHouse.description || '');
                              setEditTheme(infoHouse.theme_index);
                              setEditMode(false);
                            }}
                          >
                            <Text style={dynamicStyles.cancelBtnText}>Cancel</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            testID="save-house-btn"
                            style={[styles.confirmBtn, { backgroundColor: THEMES[editTheme].accent }]}
                            onPress={handleSaveHouseEdit}
                            disabled={saving}
                          >
                            {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.confirmBtnText}>Save</Text>}
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <View style={{ gap: 12 }}>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>Name</Text>
                          <Text style={dynamicStyles.infoValue}>{infoHouse.name}</Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>Description</Text>
                          <Text style={dynamicStyles.infoDescription}>
                            {infoHouse.description || 'No description provided.'}
                          </Text>
                        </View>
                        <View>
                          <Text style={dynamicStyles.infoLabel}>Theme</Text>
                          <Text style={dynamicStyles.infoValue}>{THEMES[infoHouse.theme_index]?.name ?? 'Unknown'}</Text>
                        </View>
                        <TouchableOpacity
                          testID="edit-house-btn"
                          style={dynamicStyles.editBtn}
                          onPress={() => setEditMode(true)}
                        >
                          <Text style={dynamicStyles.editBtnText}>Edit House</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                </>
              )}
            </View>
          </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16 },
  houseTabs: { maxHeight: 100 },
  houseTabsContent: { paddingHorizontal: 16, paddingBottom: 12, gap: 10, alignItems: 'center' },
  houseTab: { borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent', width: 100 },
  houseTabGrad: { paddingVertical: 10, paddingHorizontal: 12 },
  houseTabHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  houseTabNum: { color: 'rgba(255,255,255,0.4)', fontSize: 10, fontWeight: '700' },
  infoIconFixed: { flexShrink: 0 },
  houseBarActions: { flexDirection: 'row', gap: 8, flexShrink: 0 },
  gemList: { padding: 16, gap: 12, paddingBottom: 100 },
  gemCard: { minHeight: 110 },
  gemCardInner: { padding: 16, gap: 6 },
  gemCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gemIndexContainer: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 50 },
  gemIndex: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  dueLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  overdueBadge: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  overdueBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900', lineHeight: 16 },
  exportAllText: { fontSize: 18 },
  gemName: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  gemBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 6 },
  gemAmount: { fontSize: 15, fontWeight: '700' },
  gemFreq: { fontSize: 12, fontWeight: '400', color: 'rgba(255,255,255,0.5)' },
  penBtn: { padding: 2 },
  triCheckbox: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  triCheckSymbol: { color: '#fff', fontSize: 14, fontWeight: '800', lineHeight: 16 },
  legacyBadge: { fontSize: 11, marginTop: 2 },
  fab: {
    position: 'absolute', right: 20, bottom: 20,
    paddingVertical: 14, paddingHorizontal: 20, borderRadius: 30,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 8,
  },
  fabText: { color: '#000', fontWeight: '800', fontSize: 14 },
  themeChip: { borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  themeChipSelected: { borderColor: '#fff' },
  themeChipGrad: { paddingVertical: 8, paddingHorizontal: 14 },
  themeChipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  themeChipCompact: { borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  themeChipGradCompact: { paddingVertical: 6, paddingHorizontal: 10 },
  themeChipTextCompact: { color: '#fff', fontSize: 10, fontWeight: '700' },
  modalBtns: { flexDirection: 'row', gap: 10 },
  confirmBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  confirmBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
  charCounter: { fontSize: 11, textAlign: 'right', marginTop: 4 },
  houseIndexBadge: { alignSelf: 'flex-start', borderRadius: 10, overflow: 'hidden', marginBottom: 8 },
  houseIndexGrad: { paddingVertical: 6, paddingHorizontal: 14 },
  houseIndexText: { color: '#fff', fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
});
