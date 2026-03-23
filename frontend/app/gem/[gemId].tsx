import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { getGem, getHouse, Gem, House, getPeriodLogStatus } from '../../services/database';
import { THEMES } from '../../constants/Themes';
import { useThemeColors } from '../../hooks/useThemeColors';
import ActionHeader from '../../components/gem/ActionHeader';
import FinancialAnalytics from '../../components/gem/FinancialAnalytics';
import OriginalIntent from '../../components/gem/OriginalIntent';
import CalendarAudit from '../../components/gem/CalendarAudit';
import { getPeriodBounds } from '../../utils/periodUtils';

const DAY_LABELS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Segment = 'action' | 'analytics' | 'intent' | 'calendar';

const SEGMENT_KEYS: Segment[] = ['action', 'analytics', 'intent', 'calendar'];

export default function GemDetailScreen() {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();
  const { gemId } = useLocalSearchParams<{ gemId: string }>();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const router = useRouter();
  const [gem, setGem] = useState<Gem | null>(null);
  const [house, setHouse] = useState<House | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSegment, setActiveSegment] = useState<Segment>((tab as Segment) ?? 'action');
  const [periodStatus, setPeriodStatus] = useState<'completed' | 'missed' | null>(null);

  const STATUS_COLORS: Record<string, string> = {
    active: colors.status.active,
    stopped: colors.status.stopped,
    draft: colors.status.draft,
  };

  const loadGem = useCallback(async () => {
    if (!gemId) { setLoading(false); return; }
    try {
      const g = await getGem(Number(gemId));
      setGem(g);
      if (g) {
        const h = await getHouse(g.house_id);
        setHouse(h);
        // Compute period status for Intent tab
        if (g.is_frequency_on) {
          const { start, end } = getPeriodBounds(g);
          const status = await getPeriodLogStatus(g.id, start, end);
          setPeriodStatus(status);
        }
      }
    } catch {
      // DB error, gem stays null
    } finally {
      setLoading(false);
    }
  }, [gemId]);

  useEffect(() => { loadGem(); }, [loadGem]);

  // Silently refresh gem data whenever this screen regains focus
  // (e.g., returning from /gem/new or /gem/review after an edit)
  useFocusEffect(
    useCallback(() => {
      if (!gemId) return;
      getGem(Number(gemId)).then(g => {
        if (g) {
          setGem(g);
          getHouse(g.house_id).then(h => setHouse(h)).catch(() => {});
          if (g.is_frequency_on) {
            const { start, end } = getPeriodBounds(g);
            getPeriodLogStatus(g.id, start, end).then(s => setPeriodStatus(s)).catch(() => {});
          }
        }
      }).catch(() => {});
    }, [gemId])
  );

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.bg.primary }]}>
        <ActivityIndicator size="large" color={colors.bar.fill} />
      </View>
    );
  }

  if (!gem) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.bg.primary }]}>
        <Text style={[styles.errorText, { color: colors.text.secondary }]}>{t('gd.not_found')}</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={[styles.backBtnText, { color: colors.bar.fill }]}>{t('gd.go_back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Use the house's theme_index for Universal House Theme
  const themeIndex = house?.theme_index ?? 0;
  const theme = THEMES[themeIndex] ?? THEMES[0];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      {/* Hero Header */}
      <LinearGradient colors={[theme.gradientStart, theme.gradientEnd]} style={styles.hero}>
        <TouchableOpacity testID="gem-back-btn" onPress={() => router.back()} style={styles.backBtnHero}>
          <Text style={styles.backBtnHeroText}>{t('gd.back')}</Text>
        </TouchableOpacity>
        <View style={styles.heroContent}>
          {/* Gem Index Badge - Prominent Display */}
          <View style={styles.gemIndexBadge}>
            <Text style={[styles.gemIndexBadgeText, { color: theme.accent }]}>
              {t('gn.gem_badge', { n: String(gem.gem_index).padStart(2, '0') })}
            </Text>
          </View>
          <View style={styles.heroTop}>
            <View style={[styles.statusBadge, { backgroundColor: STATUS_COLORS[gem.status] + '30', borderColor: STATUS_COLORS[gem.status] }]}>
              <Text style={[styles.statusText, { color: STATUS_COLORS[gem.status] }]}>
                {t('gd.' + gem.status, { defaultValue: gem.status.toUpperCase() })}
              </Text>
            </View>
          </View>
          <Text style={[styles.gemName, { color: theme.textLight }]} numberOfLines={2} ellipsizeMode="tail">{gem.name}</Text>
          {(gem.is_financial ?? 1) !== 0 ? (
            <Text style={[styles.gemAmt, { color: theme.accent }]}>
              ₹{gem.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              <Text style={styles.gemFreq}>
                {(() => {
                  const FREQ_MAP: Record<string, string> = {
                    daily: t('gn.freq_day'), weekly: t('gn.freq_week'),
                    monthly: t('gn.freq_month'), quarterly: t('gn.freq_quarter'),
                    'bi-annual': t('gn.freq_halfyear'), yearly: t('gn.freq_year'),
                    '2-yearly': t('gn.freq_twoyears'),
                    day: t('gn.freq_day'), week: t('gn.freq_week'),
                    fortnight: t('gn.freq_fortnight'), month: t('gn.freq_month'),
                    quarter: t('gn.freq_quarter'), 'half-year': t('gn.freq_halfyear'),
                    year: t('gn.freq_year'), 'two-years': t('gn.freq_twoyears'),
                  };
                  if (gem.frequency === 'select_days' && gem.frequency_details) {
                    const days = gem.frequency_details.split(',').map(d => {
                      const date = new Date(2024, 0, 7 + Number(d));
                      return new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(date);
                    }).filter(Boolean).join(', ');
                    return ` / ${days}`;
                  }
                  return ` / ${FREQ_MAP[gem.frequency] ?? gem.frequency}`;
                })()}
              </Text>
            </Text>
          ) : (
            <Text style={[styles.gemAmt, { color: theme.accent }]}>
              {[gem.ch1_label, gem.ch2_enabled ? gem.ch2_label : null].filter(Boolean).join(' · ') || t('gd.measure_label')}
              {gem.ch1_target ? <Text style={styles.gemFreq}> · {t('gd.target_label')} {gem.ch1_target}</Text> : null}
            </Text>
          )}
        </View>
      </LinearGradient>

      {/* Segment Tabs */}
      <View style={[styles.segmentRow, { backgroundColor: colors.bg.secondary, borderBottomColor: colors.border.subtle }]}>
        {SEGMENT_KEYS.map(key => (
          <TouchableOpacity
            key={key}
            testID={`segment-${key}`}
            style={[styles.segmentTab, activeSegment === key && { borderBottomColor: theme.accent, borderBottomWidth: 2 }]}
            onPress={() => setActiveSegment(key)}
          >
            <Text style={[styles.segmentText, { color: activeSegment === key ? theme.accent : colors.text.tertiary }]}>
              {t(`gd.${key === 'action' ? 'actions' : key === 'calendar' ? 'calendar' : key}`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Segment Content */}
      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        {activeSegment === 'action' && (
          <ActionHeader gem={gem} onRefresh={loadGem} />
        )}
        {activeSegment === 'analytics' && (
          <FinancialAnalytics
            gemId={gem.id}
            gemName={gem.name}
            gemAmount={gem.amount}
            gemFrequency={gem.frequency}
            gemStartDate={gem.start_date}
            legacyBalance={gem.legacy_balance}
            legacyCreditBalance={(gem as any).legacy_credit_balance ?? 0}
            accent={theme.accent}
            isFinancial={gem.is_financial ?? 1}
            ch1Enabled={gem.ch1_enabled ?? 0}
            ch1Label={gem.ch1_label ?? ''}
            ch1Target={gem.ch1_target ?? 0}
            ch2Enabled={gem.ch2_enabled ?? 0}
            ch2Label={gem.ch2_label ?? ''}
            ch2Target={gem.ch2_target ?? 0}
          />
        )}
        {activeSegment === 'intent' && (
          <OriginalIntent gem={gem} accent={theme.accent} house={house} periodStatus={periodStatus} />
        )}
        {activeSegment === 'calendar' && (
          <CalendarAudit
            gemId={gem.id}
            gemUuid={gem.gem_uuid}
            gemName={gem.name}
            accent={theme.accent}
            gemFrequency={gem.frequency}
            gemFrequencyType={gem.frequency_type}
            gemFrequencyDetails={gem.frequency_details}
            defaultAmount={gem.amount}
            defaultQuantity={gem.quantity ?? 1}
            defaultPenaltyAmount={gem.penalty_amount ?? 0}
            defaultPenaltyQuantity={gem.penalty_quantity ?? 0}
            unitLabel={gem.unit_label ?? ''}
            isFinancial={gem.is_financial ?? 1}
            ch1Enabled={gem.ch1_enabled ?? 0}
            ch1Label={gem.ch1_label ?? ''}
            ch1Target={gem.ch1_target ?? 0}
            ch2Enabled={gem.ch2_enabled ?? 0}
            ch2Label={gem.ch2_label ?? ''}
            ch2Target={gem.ch2_target ?? 0}
            gemSkipWeekdays={gem.skip_weekdays ?? '[]'}
            gemSkipOccurrences={gem.skip_occurrences ?? '{}'}
            gemStartDate={gem.start_date ?? ''}
            isStepTracker={gem.is_step_tracker ?? 0}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  errorText: { fontSize: 16 },
  backBtn: { padding: 12 },
  backBtnText: { fontSize: 14 },
  hero: { paddingBottom: 20 },
  backBtnHero: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
  backBtnHeroText: { color: 'rgba(255,255,255,0.7)', fontSize: 15 },
  heroContent: { paddingHorizontal: 20, gap: 6 },
  gemIndexBadge: { 
    alignSelf: 'flex-start', 
    backgroundColor: 'rgba(0,0,0,0.3)', 
    paddingVertical: 6, 
    paddingHorizontal: 14, 
    borderRadius: 10,
    marginBottom: 4,
  },
  gemIndexBadgeText: { fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },
  heroTop: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  statusText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  gemName: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  gemAmt: { fontSize: 18, fontWeight: '700' },
  gemFreq: { fontSize: 13, fontWeight: '400', color: 'rgba(255,255,255,0.5)' },
  segmentRow: { flexDirection: 'row', borderBottomWidth: 1 },
  segmentTab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  segmentText: { fontSize: 12, fontWeight: '600' },
  content: { flex: 1 },
  contentInner: { padding: 20, paddingBottom: 40 },
});
