import React from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

// ── Golden Palette (Universal House Theme) ────────────────────────────────────
const GOLD       = '#B8860B';
const GOLD_LIGHT = '#D4A017';
const AMBER      = '#92400E';
const BG         = '#FFF8E1';
const CARD       = '#FEF3C7';
const BORDER     = '#D97706';
const NEAR_BLACK = '#1A1A1A';

// ── Section Component ─────────────────────────────────────────────────────────
function AboutSection({
  icon, header, body,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  header: string;
  body: string;
}) {
  return (
    <View style={secStyles.card}>
      <View style={secStyles.iconRow}>
        <View style={secStyles.iconBox}>
          <Feather name={icon} size={18} color={AMBER} />
        </View>
        <Text style={secStyles.header}>{header}</Text>
      </View>
      <Text style={secStyles.body}>{body}</Text>
    </View>
  );
}

const secStyles = StyleSheet.create({
  card: {
    backgroundColor: CARD, borderRadius: 14, padding: 18,
    borderWidth: 1, borderColor: BORDER + '50', gap: 10,
  },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: {
    width: 38, height: 38, borderRadius: 10,
    backgroundColor: AMBER + '18', borderWidth: 1, borderColor: AMBER + '40',
    alignItems: 'center', justifyContent: 'center',
  },
  header: { flex: 1, fontSize: 15, fontWeight: '800', color: GOLD, letterSpacing: 0.2 },
  body: { fontSize: 14, color: NEAR_BLACK, lineHeight: 22 },
});

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function AboutScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <View style={styles.container}>
      {/* Header */}
      <SafeAreaView edges={['top']} style={styles.safeTop}>
        <View style={styles.header}>
          <TouchableOpacity
            testID="about-back-btn"
            onPress={() => router.back()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="arrow-left" size={20} color={AMBER} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('about.page_title')}</Text>
          <View style={{ width: 44 }} />
        </View>
      </SafeAreaView>

      {/* Decorative blobs */}
      <View style={styles.blob1} />
      <View style={styles.blob2} />

      {/* Content */}
      <ScrollView
        testID="about-scroll"
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero diamond */}
        <View style={styles.heroBox}>
          <View style={styles.heroIcon}>
            <Text style={styles.heroIconText}>◆</Text>
          </View>
          <Text style={styles.heroTitle}>{t('gn.app_name')}</Text>
          <Text style={styles.heroSub}>{t('about.tagline')}</Text>
        </View>

        {/* Sections — icon choices: shield, settings, zap, star → map to content */}
        <AboutSection
          icon="star"
          header={t('about.philosophy.header')}
          body={t('about.philosophy.text')}
        />
        <AboutSection
          icon="settings"
          header={t('about.scheduler.header')}
          body={t('about.scheduler.text')}
        />
        <AboutSection
          icon="zap"
          header={t('about.use_cases.header')}
          body={t('about.use_cases.text')}
        />
        <AboutSection
          icon="shield"
          header={t('about.privacy.header')}
          body={t('about.privacy.text')}
        />

        {/* Version stamp */}
        <View style={styles.versionBox}>
          <View style={styles.versionDivider} />
          <Text style={styles.versionText}>{t('about.version')}</Text>
          <Text style={styles.madeFor}>{t('about.made_for')}</Text>
          <View style={styles.versionDivider} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  safeTop: { backgroundColor: BG },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: BORDER + '30',
  },
  backBtn: {
    width: 44, height: 36, alignItems: 'center', justifyContent: 'center',
    borderRadius: 10, backgroundColor: AMBER + '15',
  },
  headerTitle: { fontSize: 15, fontWeight: '800', color: NEAR_BLACK },
  blob1: {
    position: 'absolute', top: 60, right: -80,
    width: 240, height: 240, borderRadius: 120, backgroundColor: GOLD + '12',
  },
  blob2: {
    position: 'absolute', bottom: 80, left: -60,
    width: 180, height: 180, borderRadius: 90, backgroundColor: AMBER + '0A',
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, gap: 16, paddingBottom: 48 },
  heroBox: { alignItems: 'center', gap: 8, paddingVertical: 20 },
  heroIcon: {
    width: 68, height: 68, borderRadius: 18,
    backgroundColor: GOLD + '20', borderWidth: 2, borderColor: GOLD + '50',
    alignItems: 'center', justifyContent: 'center',
  },
  heroIconText: { fontSize: 30, color: GOLD },
  heroTitle: { fontSize: 26, fontWeight: '900', color: NEAR_BLACK, letterSpacing: -0.5 },
  heroSub: { fontSize: 13, color: AMBER, fontWeight: '600', letterSpacing: 0.5 },
  versionBox: { alignItems: 'center', paddingVertical: 24, gap: 6 },
  versionDivider: { width: 60, height: 1, backgroundColor: BORDER + '40' },
  versionText: { fontSize: 14, fontWeight: '800', color: GOLD, letterSpacing: 1 },
  madeFor: { fontSize: 12, color: AMBER + 'CC', fontWeight: '500', letterSpacing: 0.5 },
});
