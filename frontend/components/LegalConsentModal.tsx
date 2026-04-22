import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  Modal, Animated, Pressable, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n/index';
import { useLanguage } from '../hooks/useLanguage';

// Golden palette — matches WelcomeSplash
const GOLD = '#B8860B';
const GOLD_LIGHT = '#D4A017';
const AMBER = '#92400E';
const BG = '#FFF8E1';
const CARD = '#FEF3C7';
const NEAR_BLACK = '#1A1A1A';
const BORDER = '#D97706';

interface Props {
  visible: boolean;
  onAccept: () => void;
}

// ── Language Picker ───────────────────────────────────────────────────────────
function LanguagePicker() {
  const { i18n } = useTranslation();
  const { changeLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  // Initialize from the actual current i18n language — not hardcoded 'en'
  const [selected, setSelected] = useState<LanguageCode>(
    (i18n.language as LanguageCode) || 'en'
  );

  // Sync if language changes externally (e.g., after a reload)
  useEffect(() => {
    setSelected(i18n.language as LanguageCode || 'en');
  }, [i18n.language]);

  const handleSelect = useCallback(async (code: LanguageCode) => {
    setSelected(code);
    setOpen(false);
    // Use useLanguage.changeLanguage — persists to SecureStore AND updates i18n
    await changeLanguage(code);
  }, [changeLanguage]);

  const current = SUPPORTED_LANGUAGES.find(l => l.code === selected);

  return (
    <View style={pickerStyles.wrapper}>
      <TouchableOpacity
        testID="language-picker-btn"
        style={pickerStyles.trigger}
        onPress={() => setOpen(v => !v)}
      >
        <Feather name="globe" size={14} color={AMBER} />
        <Text style={pickerStyles.triggerText}>{current?.name ?? 'English'}</Text>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={12} color={AMBER} />
      </TouchableOpacity>

      {open && (
        <View style={pickerStyles.dropdown} testID="language-dropdown">
          <ScrollView
            style={{ maxHeight: 220 }}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {SUPPORTED_LANGUAGES.map(lang => (
              <TouchableOpacity
                key={lang.code}
                testID={`lang-option-${lang.code}`}
                style={[
                  pickerStyles.option,
                  lang.code === selected && pickerStyles.optionSelected,
                ]}
                onPress={() => handleSelect(lang.code)}
              >
                <Text style={[
                  pickerStyles.optionText,
                  lang.code === selected && { color: AMBER, fontWeight: '700' },
                ]}>
                  {lang.name}
                </Text>
                {lang.code === selected && (
                  <Feather name="check" size={12} color={AMBER} />
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const pickerStyles = StyleSheet.create({
  wrapper: { position: 'relative', zIndex: 10 },
  trigger: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: BORDER + '80', borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 7,
    backgroundColor: CARD,
  },
  triggerText: { fontSize: 12, fontWeight: '600', color: AMBER, flex: 1 },
  dropdown: {
    position: 'absolute', top: 38, right: 0, minWidth: 200,
    backgroundColor: BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 10, zIndex: 100, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
      android: { elevation: 8 },
    }),
  },
  option: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: BORDER + '40',
  },
  optionSelected: { backgroundColor: CARD },
  optionText: { fontSize: 13, color: NEAR_BLACK },
});

// ── Section Card ──────────────────────────────────────────────────────────────
function SectionCard({
  num, title, text,
}: { num: string; title: string; text: string }) {
  return (
    <View style={sectionStyles.card} testID={`legal-section-${num}`}>
      <View style={sectionStyles.headerRow}>
        <View style={sectionStyles.numBadge}>
          <Text style={sectionStyles.numText}>{num}</Text>
        </View>
        <Text style={sectionStyles.title}>{title}</Text>
      </View>
      <Text style={sectionStyles.body}>{text}</Text>
    </View>
  );
}

const sectionStyles = StyleSheet.create({
  card: {
    backgroundColor: CARD, borderRadius: 12,
    borderWidth: 1, borderColor: BORDER + '40',
    padding: 16, gap: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  numBadge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: AMBER, alignItems: 'center', justifyContent: 'center',
  },
  numText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  title: { flex: 1, fontSize: 13, fontWeight: '800', color: AMBER, letterSpacing: 0.4 },
  body: { fontSize: 13, color: NEAR_BLACK, lineHeight: 20 },
});

// ── Main Modal ────────────────────────────────────────────────────────────────
export default function LegalConsentModal({ visible, onAccept }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const [checked, setChecked] = useState(false);
  const checkAnim = useRef(new Animated.Value(0)).current;

  const canContinue = scrolledToBottom && checked;

  const handleScroll = useCallback((event: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const distFromBottom = contentSize.height - contentOffset.y - layoutMeasurement.height;
    if (distFromBottom <= 32) {
      setScrolledToBottom(true);
    }
  }, []);

  const handleCheck = () => {
    const next = !checked;
    setChecked(next);
    Animated.spring(checkAnim, {
      toValue: next ? 1 : 0, useNativeDriver: true, speed: 30,
    }).start();
  };

  const sections = [
    { num: '1', title: t('legal.section1.title'), text: t('legal.section1.text') },
    { num: '2', title: t('legal.section2.title'), text: t('legal.section2.text') },
    { num: '3', title: t('legal.section3.title'), text: t('legal.section3.text') },
    { num: '4', title: t('legal.section4.title'), text: t('legal.section4.text') },
    { num: '5', title: t('legal.section5.title'), text: t('legal.section5.text') },
  ];

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent>
      <View style={styles.container}>
        {/* Decorative blobs */}
        <View style={styles.blob1} />
        <View style={styles.blob2} />

        {/* Top bar — dynamic inset for iOS notch / Android status bar */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 20) + 8 }]}>
          <View style={styles.logoRow}>
            <Text style={styles.logoIcon}>◆</Text>
            <Text style={styles.logoName}>{t('gn.app_name')}</Text>
          </View>
          <LanguagePicker />
        </View>

        {/* Header */}
        <View style={styles.headerBox}>
          <Feather name="alert-triangle" size={22} color={AMBER} />
          <Text style={styles.mainTitle}>{t('legal.title')}</Text>
          <Text style={styles.subtitle}>{t('legal.subtitle')}</Text>
        </View>

        {/* Scrollable Content */}
        <ScrollView
          testID="legal-scroll"
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={true}
          indicatorStyle="black"
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {sections.map(s => (
            <SectionCard key={s.num} num={s.num} title={s.title} text={s.text} />
          ))}

          {/* Bottom marker */}
          <View style={styles.bottomMarker} testID="legal-bottom-marker">
            <Feather name="check-circle" size={20} color={scrolledToBottom ? '#22C55E' : BORDER} />
            <Text style={[styles.bottomMarkerText, { color: scrolledToBottom ? '#22C55E' : GOLD }]}>
              {scrolledToBottom ? t('legal.all_reviewed') : t('legal.keep_scrolling')}
            </Text>
          </View>
        </ScrollView>

        {/* Consent Footer — extra paddingBottom clears Android nav bar */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) + 14 }]}>
          {/* Checkbox — only tappable after user has scrolled to bottom */}
          <Pressable
            testID="consent-checkbox"
            style={[styles.checkRow, !scrolledToBottom && { opacity: 0.4 }]}
            onPress={scrolledToBottom ? handleCheck : undefined}
            disabled={!scrolledToBottom}
          >
            <Animated.View style={[
              styles.checkbox,
              { borderColor: checked ? AMBER : BORDER },
              checked && { backgroundColor: AMBER },
              { transform: [{ scale: checkAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] },
            ]}>
              {checked && <Feather name="check" size={13} color="#FFF" />}
            </Animated.View>
            <Text style={styles.checkLabel}>{t('legal.consent_checkbox')}</Text>
          </Pressable>

          {/* Continue button */}
          <TouchableOpacity
            testID="continue-to-dashboard-btn"
            style={[
              styles.continueBtn,
              !canContinue && styles.continueBtnDisabled,
            ]}
            onPress={canContinue ? onAccept : undefined}
            disabled={!canContinue}
            activeOpacity={0.85}
          >
            <Text style={[
              styles.continueBtnText,
              !canContinue && styles.continueBtnTextDisabled,
            ]}>
              {canContinue ? t('legal.continue_btn') : t('legal.continue_btn_disabled_hint')}
            </Text>
            {canContinue && <Feather name="arrow-right" size={16} color="#000" style={{ marginLeft: 6 }} />}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1, backgroundColor: BG,
  },
  blob1: {
    position: 'absolute', top: -80, right: -80,
    width: 260, height: 260, borderRadius: 130, backgroundColor: GOLD + '14',
  },
  blob2: {
    position: 'absolute', bottom: -60, left: -60,
    width: 200, height: 200, borderRadius: 100, backgroundColor: AMBER + '0A',
  },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: BORDER + '30',
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoIcon: { fontSize: 18, color: GOLD },
  logoName: { fontSize: 15, fontWeight: '900', color: NEAR_BLACK, letterSpacing: -0.3 },
  headerBox: {
    alignItems: 'center', paddingHorizontal: 24, paddingVertical: 16, gap: 6,
    borderBottomWidth: 1, borderBottomColor: BORDER + '20',
  },
  mainTitle: {
    fontSize: 15, fontWeight: '900', color: AMBER, textAlign: 'center',
    letterSpacing: 0.5, lineHeight: 22,
  },
  subtitle: { fontSize: 12, color: NEAR_BLACK + 'AA', textAlign: 'center' },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 12, paddingBottom: 24 },
  bottomMarker: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 16,
  },
  bottomMarkerText: { fontSize: 12, fontWeight: '600' },
  footer: {
    padding: 20, gap: 14,
    borderTopWidth: 1, borderTopColor: BORDER + '30',
    backgroundColor: BG,
  },
  checkRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
  },
  checkLabel: {
    flex: 1, fontSize: 12, color: NEAR_BLACK, lineHeight: 18, fontWeight: '500',
  },
  continueBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: GOLD, borderRadius: 14, paddingVertical: 15, gap: 4,
  },
  continueBtnDisabled: {
    backgroundColor: BORDER + '30',
  },
  continueBtnText: {
    color: '#000', fontWeight: '800', fontSize: 14, letterSpacing: 0.3,
  },
  continueBtnTextDisabled: {
    color: AMBER + 'AA',
  },
});
