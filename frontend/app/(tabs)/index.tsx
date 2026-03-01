import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, ScrollView, Modal,
  TextInput, KeyboardAvoidingView, Platform, ActivityIndicator,
  Alert, StyleSheet, SafeAreaView, Animated
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { format } from 'date-fns';
import { useApp } from '../../store/AppContext';
import GradientCard from '../../components/ui/GradientCard';
import BarMeter from '../../components/ui/BarMeter';
import { THEMES } from '../../constants/Themes';
import { Colors } from '../../constants/Colors';
import { Gem, getGems, upsertGemLog, getTodayLoggedGems, getLastLogDates } from '../../services/database';
import { exportAllHousesPDF } from '../../services/pdfExport';
import { isGemOverdue } from '../../utils/overdueUtils';

const STATUS_COLORS: Record<string, string> = {
  active: Colors.status.active,
  stopped: Colors.status.stopped,
  draft: Colors.status.draft,
};

function GemCard({
  gem, themeIndex, onPress, isLoggedToday, onQuickLog, isOverdue,
}: {
  gem: Gem; themeIndex: number; onPress: () => void;
  isLoggedToday: boolean; onQuickLog: (id: number) => void;
  isOverdue: boolean;
}) {
  const theme = THEMES[themeIndex] ?? THEMES[0];
  const scale = useRef(new Animated.Value(1)).current;
  const [logging, setLogging] = useState(false);

  const handleQuickLog = async (e: any) => {
    e.stopPropagation?.();
    if (isLoggedToday || logging) return;
    setLogging(true);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      await upsertGemLog(gem.id, today, gem.amount, 'Quick log');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Animated.sequence([
        Animated.spring(scale, { toValue: 1.04, useNativeDriver: true, speed: 50 }),
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30 }),
      ]).start();
      onQuickLog(gem.id);
    } finally {
      setLogging(false);
    }
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity testID={`gem-card-${gem.id}`} onPress={onPress} activeOpacity={0.85}>
        <GradientCard themeIndex={themeIndex} style={styles.gemCard}>
          <View style={styles.gemCardInner}>
            <View style={styles.gemCardTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.gemIndex, { color: theme.accent }]}>
                  #{String(gem.gem_index).padStart(2, '0')}
                </Text>
                {isOverdue && (
                  <View style={styles.overdueBadge}>
                    <Text style={styles.overdueBadgeText}>!</Text>
                  </View>
                )}
              </View>
              <View style={[styles.statusBadge, { backgroundColor: STATUS_COLORS[gem.status] + '30', borderColor: STATUS_COLORS[gem.status] }]}>
                <Text style={[styles.statusText, { color: STATUS_COLORS[gem.status] }]}>
                  {gem.status.toUpperCase()}
                </Text>
              </View>
            </View>
            <Text style={[styles.gemName, { color: theme.textLight }]} numberOfLines={1}>{gem.name}</Text>
            <View style={styles.gemBottom}>
              <Text style={[styles.gemAmount, { color: theme.accent }]}>
                ₹{gem.amount.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                <Text style={styles.gemFreq}>
                  {gem.frequency === 'select_days' && gem.frequency_details
                    ? ` / ${gem.frequency_details.split(',').map((d: string) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(d)]).filter(Boolean).join(', ')}`
                    : ` / ${gem.frequency}`}
                </Text>
              </Text>
              {gem.status === 'active' && (
                <TouchableOpacity
                  testID={`quick-log-${gem.id}`}
                  style={[
                    styles.quickLogBtn,
                    isLoggedToday
                      ? { backgroundColor: Colors.status.active + '25', borderColor: Colors.status.active }
                      : { backgroundColor: theme.accent + '20', borderColor: theme.accent },
                  ]}
                  onPress={handleQuickLog}
                  disabled={isLoggedToday || logging}
                >
                  {logging ? (
                    <ActivityIndicator size="small" color={theme.accent} />
                  ) : (
                    <Text style={[styles.quickLogText, { color: isLoggedToday ? Colors.status.active : theme.accent }]}>
                      {isLoggedToday ? '✓ Today' : '⚡ Log'}
                    </Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
            {gem.legacy_balance > 0 && (
              <Text style={styles.legacyBadge}>Legacy ₹{gem.legacy_balance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
            )}
          </View>
        </GradientCard>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function HouseDashboard() {
  const router = useRouter();
  const { wallet, houses, gems, selectedHouseId, dbIntegrity, loading,
    setSelectedHouse, createHouseAction, deleteHouseAction, refreshGems } = useApp();
  const [localGems, setLocalGems] = useState<Gem[]>([]);
  const [todayLogged, setTodayLogged] = useState<Set<number>>(new Set());
  const [lastLogDates, setLastLogDates] = useState<Record<number, string | null>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddHouse, setShowAddHouse] = useState(false);
  const [houseName, setHouseName] = useState('');
  const [houseTheme, setHouseTheme] = useState(0);
  const [creating, setCreating] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);

  const loadHouseData = useCallback(async (houseId: number) => {
    const g = await getGems(houseId);
    setLocalGems(g);
    const logged = await getTodayLoggedGems(houseId);
    setTodayLogged(logged);
    const activeIds = g.filter(gem => gem.status === 'active').map(gem => gem.id);
    const dates = await getLastLogDates(activeIds);
    setLastLogDates(dates);
  }, []);

  useEffect(() => {
    if (selectedHouseId) {
      loadHouseData(selectedHouseId);
    } else {
      setLocalGems([]);
      setTodayLogged(new Set());
    }
  }, [selectedHouseId, gems]);

  const handleQuickLog = useCallback((gemId: number) => {
    setTodayLogged(prev => new Set([...prev, gemId]));
    const today = new Date().toISOString().split('T')[0];
    setLastLogDates(prev => ({ ...prev, [gemId]: today }));
  }, []);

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
      const h = await createHouseAction(houseName.trim(), houseTheme);
      if (!h) { Alert.alert('Error', 'Maximum 15 houses reached.'); }
      else { setShowAddHouse(false); setHouseName(''); setHouseTheme(0); }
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

  const selectedHouse = houses.find(h => h.id === selectedHouseId);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.bar.fill} />
        <Text style={styles.loadingText}>Opening Vault...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.appTitle}>GemsLogVault</Text>
          {!dbIntegrity && (
            <Text style={styles.integrityWarning}>⚠ Integrity Warning</Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {houses.length > 0 && (
            <TouchableOpacity
              testID="export-all-btn"
              onPress={handleExportAll}
              disabled={exportingAll}
              style={styles.exportAllBtn}
            >
              {exportingAll
                ? <ActivityIndicator size="small" color={Colors.bar.fill} />
                : <Text style={styles.exportAllText}>📤</Text>
              }
            </TouchableOpacity>
          )}
          <BarMeter balance={wallet.balance} reserved={wallet.reserved} compact />
        </View>
      </View>

      {/* House Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.houseTabs} contentContainerStyle={styles.houseTabsContent}>
        {houses.map(h => {
          const theme = THEMES[h.theme_index] ?? THEMES[0];
          const isSelected = h.id === selectedHouseId;
          return (
            <TouchableOpacity
              key={h.id}
              testID={`house-tab-${h.id}`}
              onPress={() => handleSelectHouse(h.id)}
              style={[styles.houseTab, isSelected && { borderColor: theme.accent }]}
            >
              <LinearGradient
                colors={isSelected ? [theme.gradientStart, theme.gradientEnd] : ['#1a1a1a', '#111']}
                style={styles.houseTabGrad}
              >
                <Text style={styles.houseTabNum}>#{String(h.id).padStart(2, '0')}</Text>
                <Text style={[styles.houseTabName, isSelected && { color: theme.accent }]} numberOfLines={1}>
                  {h.name}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          );
        })}
        {houses.length < 15 && (
          <TouchableOpacity
            testID="add-house-btn"
            style={styles.addHouseTab}
            onPress={() => setShowAddHouse(true)}
          >
            <Text style={styles.addHouseText}>+</Text>
            <Text style={styles.addHouseLabel}>New</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* House Actions Bar */}
      {selectedHouse && (
        <View style={styles.houseBar}>
          <Text style={styles.houseBarTitle}>
            {selectedHouse.name}
            <Text style={styles.houseBarCount}> · {localGems.length}/50 gems</Text>
          </Text>
          <View style={styles.houseBarActions}>
            <TouchableOpacity
              testID="view-house-report-btn"
              onPress={() => router.push(`/house/${selectedHouseId}/report`)}
              style={styles.houseBarBtn}
            >
              <Text style={styles.houseBarBtnText}>Report</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="delete-house-btn" onPress={handleDeleteHouse} style={styles.houseBarBtnDanger}>
              <Text style={styles.houseBarBtnDangerText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Search Bar */}
      {selectedHouseId && (
        <View style={styles.searchRow}>
          <TextInput
            testID="gem-search-input"
            style={styles.searchInput}
            placeholder="Search gems..."
            placeholderTextColor={Colors.text.tertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <Text style={styles.searchCount}>{filteredGems.length}</Text>
          )}
        </View>
      )}

      {/* Gem List */}
      {!selectedHouseId ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🏚</Text>
          <Text style={styles.emptyTitle}>No Houses Yet</Text>
          <Text style={styles.emptyText}>Add your first House to get started.</Text>
          <TouchableOpacity testID="add-first-house-btn" style={styles.emptyBtn} onPress={() => setShowAddHouse(true)}>
            <Text style={styles.emptyBtnText}>Create House</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          testID="gem-list"
          data={filteredGems}
          keyExtractor={g => String(g.id)}
          contentContainerStyle={styles.gemList}
          ListEmptyComponent={
            <View style={styles.emptyGems}>
              <Text style={styles.emptyGemEmoji}>{searchQuery ? '🔍' : '💎'}</Text>
              <Text style={styles.emptyGemText}>
                {searchQuery ? `No gems match "${searchQuery}"` : 'No Gems in this House yet.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <GemCard
              gem={item}
              themeIndex={selectedHouse?.theme_index ?? 0}
              onPress={() => router.push(`/gem/${item.id}`)}
              isLoggedToday={todayLogged.has(item.id)}
              onQuickLog={handleQuickLog}
              isOverdue={isGemOverdue(item, lastLogDates[item.id] ?? null)}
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
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>New House</Text>
              <TextInput
                testID="house-name-input"
                style={styles.input}
                placeholder="House Name"
                placeholderTextColor={Colors.text.tertiary}
                value={houseName}
                onChangeText={setHouseName}
                autoFocus
              />
              <Text style={styles.themeLabel}>Choose Theme</Text>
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
                <TouchableOpacity testID="cancel-house-btn" style={styles.cancelBtn} onPress={() => setShowAddHouse(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg.primary },
  loadingContainer: { flex: 1, backgroundColor: Colors.bg.primary, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: Colors.text.secondary, fontSize: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16 },
  appTitle: { color: Colors.text.primary, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  integrityWarning: { color: Colors.status.warning, fontSize: 11, marginTop: 2 },
  houseTabs: { maxHeight: 84 },
  houseTabsContent: { paddingHorizontal: 16, paddingBottom: 8, gap: 10, alignItems: 'center' },
  houseTab: { borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent', minWidth: 90 },
  houseTabGrad: { paddingVertical: 10, paddingHorizontal: 12 },
  houseTabNum: { color: 'rgba(255,255,255,0.4)', fontSize: 10, fontWeight: '700' },
  houseTabName: { color: Colors.text.primary, fontSize: 13, fontWeight: '700', marginTop: 2, maxWidth: 80 },
  addHouseTab: {
    width: 64, height: 64, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1, borderColor: Colors.border.subtle, alignItems: 'center', justifyContent: 'center',
    borderStyle: 'dashed',
  },
  addHouseText: { color: Colors.text.secondary, fontSize: 22, lineHeight: 26 },
  addHouseLabel: { color: Colors.text.tertiary, fontSize: 10, fontWeight: '600' },
  houseBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: Colors.border.subtle,
  },
  houseBarTitle: { color: Colors.text.primary, fontSize: 14, fontWeight: '700' },
  houseBarCount: { color: Colors.text.tertiary, fontSize: 12, fontWeight: '400' },
  houseBarActions: { flexDirection: 'row', gap: 8 },
  houseBarBtn: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.08)' },
  houseBarBtnText: { color: Colors.text.secondary, fontSize: 12, fontWeight: '600' },
  houseBarBtnDanger: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.12)' },
  houseBarBtnDangerText: { color: Colors.status.error, fontSize: 12, fontWeight: '600' },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 8, marginBottom: 4,
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border.subtle,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1, paddingVertical: 10, color: Colors.text.primary, fontSize: 14,
  },
  searchCount: {
    color: Colors.text.tertiary, fontSize: 12, paddingLeft: 8,
  },
  gemList: { padding: 16, gap: 12, paddingBottom: 100 },
  gemCard: { minHeight: 110 },
  gemCardInner: { padding: 16, gap: 6 },
  gemCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gemIndex: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  statusText: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  overdueBadge: {
    backgroundColor: Colors.status.error,
    width: 16, height: 16, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  overdueBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900', lineHeight: 16 },
  exportAllBtn: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  exportAllText: { fontSize: 18 },
  gemName: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  gemBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  gemAmount: { fontSize: 15, fontWeight: '700' },
  gemFreq: { fontSize: 12, fontWeight: '400', color: 'rgba(255,255,255,0.5)' },
  quickLogBtn: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, minWidth: 72, alignItems: 'center',
  },
  quickLogText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  legacyBadge: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 2 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 40 },
  emptyEmoji: { fontSize: 48 },
  emptyTitle: { color: Colors.text.primary, fontSize: 20, fontWeight: '700' },
  emptyText: { color: Colors.text.secondary, fontSize: 14, textAlign: 'center' },
  emptyBtn: { marginTop: 12, backgroundColor: Colors.bar.fill, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 12 },
  emptyBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
  emptyGems: { alignItems: 'center', paddingTop: 60, gap: 8 },
  emptyGemEmoji: { fontSize: 40 },
  emptyGemText: { color: Colors.text.secondary, fontSize: 14 },
  fab: {
    position: 'absolute', right: 20, bottom: 20,
    paddingVertical: 14, paddingHorizontal: 20, borderRadius: 30,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 8,
  },
  fabText: { color: '#000', fontWeight: '800', fontSize: 14 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: '#121212', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 14 },
  modalTitle: { color: Colors.text.primary, fontSize: 18, fontWeight: '800' },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 14, color: '#fff',
    fontSize: 16, borderWidth: 1, borderColor: Colors.border.base,
  },
  themeLabel: { color: Colors.text.secondary, fontSize: 13, fontWeight: '600' },
  themeChip: { borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  themeChipSelected: { borderColor: '#fff' },
  themeChipGrad: { paddingVertical: 8, paddingHorizontal: 14 },
  themeChipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  modalBtns: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.07)', alignItems: 'center' },
  cancelBtnText: { color: Colors.text.secondary, fontWeight: '600', fontSize: 15 },
  confirmBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  confirmBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
});
