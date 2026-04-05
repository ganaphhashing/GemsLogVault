import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, Alert, StyleSheet, Modal,
  ScrollView, ActivityIndicator, Platform, Share, Linking, I18nManager,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../../i18n/index';
import { useLanguage } from '../../hooks/useLanguage';
import { exportBackup, importBackup } from '../../services/backup';
import { setMeta, getMeta, getAllGemsWithHouse } from '../../services/database';
import { getNextFutureEventMs } from '../../utils/periodUtils';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useApp } from '../../store/AppContext';

// Lazy-load expo-notifications to prevent crash in Expo Go SDK 53
let Notifications: typeof import('expo-notifications') | null = null;
async function getNotifications() {
  if (Notifications) return Notifications;
  if (Platform.OS === 'web') return null;
  try {
    Notifications = await import('expo-notifications');
    return Notifications;
  } catch { return null; }
}

const CONSENT_KEY = 'legal_consent_v1';

// App Store / Play Store URLs — update with real links before publishing
const STORE_URL_IOS = 'https://apps.apple.com/app/gemslogvault/id0000000000';
const STORE_URL_ANDROID = 'market://details?id=com.gemslogvault';
const STORE_URL_ANDROID_WEB = 'https://play.google.com/store/apps/details?id=com.gemslogvault';

// ── Scheduled Alarms Section ──────────────────────────────────────────────────

interface ScheduledAlarm {
  id: string;
  gemName: string;
  houseLabel: string;
  scheduledAt: string;
  triggerMs: number;
}

function ScheduledAlarmsSection({ colors }: { colors: any }) {
  const { t, i18n } = useTranslation();
  const [alarms, setAlarms] = useState<ScheduledAlarm[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAlarms = useCallback(async () => {
    setLoading(true);
    try {
      const allGems = await getAllGemsWithHouse();
      const now = Date.now();

      const parsed: ScheduledAlarm[] = allGems
        .filter(g => g.is_alarm_on === 1 && g.status === 'active')
        .map(g => {
          // Strict next-future: no grace window, purely time-based
          const triggerMs = getNextFutureEventMs(g, now);
          const houseNum = String(g.house_id).padStart(2, '0');
          const houseLabel = `${t('gn.house_badge', { n: houseNum })} · ${(g as any).house_name ?? ''}`;
          const scheduledAt = new Date(triggerMs).toLocaleString(
            i18n.language,
            { dateStyle: 'medium', timeStyle: 'short' }
          );
          return { id: g.gem_uuid ?? String(g.id), gemName: g.name, houseLabel, scheduledAt, triggerMs };
        })
        .sort((a, b) => a.triggerMs - b.triggerMs)
        .slice(0, 50);

      setAlarms(parsed);
    } catch {
      setAlarms([]);
    }
    setLoading(false);
  }, [i18n.language, t]);

  useFocusEffect(useCallback(() => { loadAlarms(); }, [loadAlarms]));

  // Load the last DB sign timestamp whenever Settings tab is focused
  useFocusEffect(useCallback(() => {
    getMeta('db_signed_at').then(ts => setDbSignedAt(ts)).catch(() => {});
  }, []));

  const cancelAlarm = async (gemUuid: string) => {
    const N = await getNotifications();
    Alert.alert(t('sp.alarms_cancel'), t('sp.alarm_cancel_body'), [
      { text: t('sp.keep'), style: 'cancel' },
      { text: t('sp.alarms_cancel'), style: 'destructive', onPress: async () => {
        if (N) await N.cancelScheduledNotificationAsync(gemUuid).catch(() => {});
        setAlarms(prev => prev.filter(a => a.id !== gemUuid));
      }},
    ]);
  };

  return (
    <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
      <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.alarms')}</Text>

      {loading ? (
        <ActivityIndicator size="small" color={colors.accent} style={{ marginVertical: 12 }} />
      ) : alarms.length === 0 ? (
        <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>{t('sp.alarms_empty')}</Text>
      ) : (
        <ScrollView
          style={{ maxHeight: Math.min(alarms.length, 5) * 64, minHeight: 64 }}
          showsVerticalScrollIndicator
          nestedScrollEnabled
          scrollEnabled
        >
          {alarms.map(alarm => (
            <View key={alarm.id} style={[styles.alarmRow, { borderColor: colors.border.base }]}>
              <View style={styles.alarmInfo}>
                <Text style={[styles.alarmGemName, { color: colors.text.primary }]}>{alarm.gemName}</Text>
                <Text style={[styles.alarmTime, { color: colors.accent, fontSize: 10, marginBottom: 2 }]}>{alarm.houseLabel}</Text>
                <Text style={[styles.alarmTime, { color: colors.text.tertiary }]}>{alarm.scheduledAt}</Text>
              </View>
              <TouchableOpacity
                testID={`cancel-alarm-${alarm.id}`}
                style={[styles.cancelAlarmBtn, { borderColor: colors.status.error }]}
                onPress={() => cancelAlarm(alarm.id)}
              >
                <Text style={[styles.cancelAlarmText, { color: colors.status.error }]}>{t('sp.alarms_cancel')}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}

      <Text style={[styles.sectionDesc, { color: colors.text.tertiary, marginTop: 8, fontStyle: 'italic' }]}>
        {t('sp.alarms_hint')}
      </Text>
    </View>
  );
}

const LANG_KEY = 'app_language';

// ── Main Settings Screen ───────────────────────────────────────────────────────
import { SecurityAuditScreen } from '../../components/debug/SecurityAuditScreen';

export default function SettingsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const { currentLang, changeLanguage } = useLanguage();
  const { t } = useTranslation();
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const [dbSignedAt, setDbSignedAt] = useState<string | null>(null);
  const { loading } = useApp();

  // ── Hidden Debug Menu (5 taps on version number) ───────────────────────────
  const [debugTapCount, setDebugTapCount] = useState(0);
  const [showDebugMenu, setShowDebugMenu] = useState(false);
  const [showAudit, setShowAudit] = useState(false);

  const handleVersionTap = useCallback(() => {
    setDebugTapCount(prev => {
      const next = prev + 1;
      if (next >= 5) {
        setShowDebugMenu(true);
        return 0;
      }
      return next;
    });
  }, []);

  // Re-read db_signed_at once AppContext finishes init (after signDB() completes).
  // This fixes the race condition where useFocusEffect reads null before signDB writes.
  useEffect(() => {
    if (!loading) {
      getMeta('db_signed_at').then(ts => setDbSignedAt(ts)).catch(() => {});
    }
  }, [loading]);

  // Relative-time helper — uses i18n keys for all time units
  const relativeTime = useCallback((tsStr: string | null): string => {
    if (!tsStr) return t('sp.sec_verified_never');
    const ms = parseInt(tsStr, 10);
    if (isNaN(ms)) return t('sp.sec_verified_never');
    const diff = Math.floor((Date.now() - ms) / 1000); // seconds ago
    if (diff < 60) return t('sp.sec_verified_just_now');
    if (diff < 3600) return t('sp.sec_verified_min_ago', { n: Math.floor(diff / 60) });
    if (diff < 86400) return t('sp.sec_verified_hrs_ago', { n: Math.floor(diff / 3600) });
    return t('sp.sec_verified_days_ago', { n: Math.floor(diff / 86400) });
  }, [t]);

  const handleLanguageChange = async (code: LanguageCode) => {
    setLangPickerOpen(false);
    // No change selected
    if (code === currentLang) return;

    const langName = SUPPORTED_LANGUAGES.find(l => l.code === code)?.name ?? code;

    // On web: hot-reload works — just change inline
    if (Platform.OS === 'web') {
      await changeLanguage(code);
      return;
    }

    // On native: show confirmation BEFORE changing anything
    Alert.alert(
      t('sp.lang_confirm_title'),
      t('sp.lang_confirm_msg', { lang: langName }),
      [
        { text: t('dp.cancel'), style: 'cancel' },
        {
          text: 'OK',
          onPress: async () => {
            try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* ignore */ }
              // Clear consent so disclaimer re-appears in the new language after reload
              try { await SecureStore.deleteItemAsync(CONSENT_KEY); } catch { /* ignore */ }
              try { await setMeta('legal_consent', ''); } catch { /* ignore */ }
              // Try OTA reload (production), then dev reload (Expo Go), then manual
            try {
              await Updates.reloadAsync();
            } catch {
              try {
                const { DevSettings } = require('react-native');
                DevSettings.reload();
              } catch {
                Alert.alert(
                  t('sp.manual_restart_title'),
                  t('sp.manual_restart_msg')
                );
              }
            }
          },
        },
      ]
    );
  };

  const handleReReadDisclaimer = () => {
    Alert.alert(
      t('sp.reread_title'),
      t('sp.reread_msg'),
      [
        { text: t('dp.cancel'), style: 'cancel' },
        {
          text: t('sp.show_disclaimer'), onPress: async () => {
            try { await SecureStore.deleteItemAsync(CONSENT_KEY); } catch { /* web */ }
            try { await setMeta('legal_consent', ''); } catch { /* ignore */ }
            Alert.alert(t('sp.disclaimer_reset_title'), t('sp.disclaimer_reset_msg'));
          }
        },
      ]
    );
  };

  const handleExport = async () => {
    Alert.alert(
      t('sp.export_confirm_title', { defaultValue: 'Export Backup' }),
      t('sp.export_confirm_msg', { defaultValue: 'Exporting will include Gem data only. Unused Bars in the wallet will be set to zero in the backup and will NOT be restored. You will need to purchase new Bars after restoring this backup. Proceed?' }),
      [
        { text: t('dp.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
        {
          text: t('sp.export_confirm_ok', { defaultValue: 'Export' }),
          onPress: async () => {
            setExporting(true);
            try {
              const result = await exportBackup();
              Alert.alert(result.success ? t('sp.export_success') : t('sp.export_fail'), result.message);
            } finally { setExporting(false); }
          },
        },
      ]
    );
  };

  const handleImport = () => {
    Alert.alert(
      t('sp.restore_title'),
      t('sp.restore_msg'),
      [
        { text: t('dp.cancel'), style: 'cancel' },
        {
          text: t('sp.import_confirm'), onPress: async () => {
            setImporting(true);
            try {
              const result = await importBackup();
              Alert.alert(result.success ? t('sp.restore_success') : t('sp.restore_fail'), result.message);
            } finally { setImporting(false); }
          }
        },
      ]
    );
  };

  const handleRateApp = async () => {
    const url = Platform.OS === 'ios' ? STORE_URL_IOS
      : Platform.OS === 'android' ? STORE_URL_ANDROID
      : STORE_URL_ANDROID_WEB;
    const canOpen = await Linking.canOpenURL(url).catch(() => false);
    await Linking.openURL(canOpen ? url : STORE_URL_ANDROID_WEB);
  };

  const handleShare = async () => {
    try {
      await Share.share({
        title: t('gn.app_name'),
        message: `${t('sp.share_sub')}\n\n${STORE_URL_ANDROID_WEB}`,
      });
    } catch { /* cancelled */ }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text.primary }]}>{t('sp.title')}</Text>

        {/* Legal Disclaimer — top of screen */}
        <View style={{ borderRadius: 10, borderWidth: 2, borderColor: '#DC2626', backgroundColor: '#FEF2F2', padding: 16, marginBottom: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: '900', color: '#DC2626', letterSpacing: 1.5, marginBottom: 8, textTransform: 'uppercase' }}>
            {t('sp.disclaimer_heading', { defaultValue: 'DISCLAIMER' })}
          </Text>
          <Text style={{ fontSize: 11, fontWeight: '600', color: '#7F1D1D', lineHeight: 18 }}>
            {t('sp.legal_disclaimer')}
          </Text>
        </View>

        {/* Scheduled Alarms */}
        <ScheduledAlarmsSection colors={colors} />

        {/* Backup Section */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.backup')}</Text>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            {t('sp.backup_desc')}
          </Text>
          <Text style={[styles.sectionDesc, { color: '#F59E0B', marginTop: 6, fontWeight: '600', fontSize: 12 }]}>
            {t('sp.backup_wallet_warning', { defaultValue: 'Backup contains Gem data only. Unused Bars in the wallet will be removed during export and will not be restored.' })}
          </Text>
          <TouchableOpacity
            testID="export-backup-btn"
            style={[styles.actionBtn, { backgroundColor: colors.bar.fill }]}
            onPress={handleExport}
            disabled={exporting}
          >
            {exporting ? <ActivityIndicator color="#000" /> : (
              <View>
                <Text style={styles.actionBtnTitle}>{t('sp.export_btn')}</Text>
                <Text style={styles.actionBtnSub}>{t('sp.export_sub')}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            testID="import-backup-btn"
            style={[styles.importBtn, { backgroundColor: colors.bg.card, borderColor: colors.bar.fill }]}
            onPress={handleImport}
            disabled={importing}
          >
            {importing ? <ActivityIndicator color={colors.bar.fill} /> : (
              <View>
                <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>{t('sp.import_btn')}</Text>
                <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>{t('sp.import_sub')}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Security Section */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.security')}</Text>
          {[
            [t('sp.sec_storage'), t('sp.sec_storage_val')],
            [t('sp.sec_encryption'), t('sp.sec_encryption_val')],
            [t('sp.sec_integrity'), t('sp.sec_integrity_val')],
            [t('sp.sec_fifo'), t('sp.sec_fifo_val')],
            [t('sp.sec_cloud'), t('sp.sec_cloud_val')],
            [t('sp.sec_analytics_key'), t('sp.sec_analytics_val')],
            [t('sp.sec_last_verified'), relativeTime(dbSignedAt)],
          ].map(([k, v]) => (
            <View key={k} style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.infoKey, { color: colors.text.secondary }]}>{k}</Text>
              <Text style={[styles.infoVal, { color: colors.text.primary }]}>{v}</Text>
            </View>
          ))}
        </View>

        {/* App Info */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.about_section')}</Text>
          {[
            [t('sp.about_app_key'), t('gn.app_name')],
            [t('sp.houses_limit_key', { defaultValue: 'Houses' }), t('sp.houses_limit')],
            [t('sp.gems_limit_key', { defaultValue: 'Gems/House' }), t('sp.gems_limit')],
          ].map(([k, v]) => (
            <View key={k} style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.infoKey, { color: colors.text.secondary }]}>{k}</Text>
              <Text style={[styles.infoVal, { color: colors.text.primary }]}>{v}</Text>
            </View>
          ))}
          {/* Version row — tap 5× to open hidden Debug Menu */}
          <TouchableOpacity
            testID="version-row-debug-tap"
            onPress={handleVersionTap}
            activeOpacity={1}
            style={[styles.infoRow, { borderBottomColor: 'transparent' }]}
          >
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>{t('sp.about_version_key')}</Text>
            <Text style={[styles.infoVal, { color: colors.text.primary }]}>1.0.0</Text>
          </TouchableOpacity>
        </View>

        {/* Language & Region */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.lang_region')}</Text>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            {t('sp.lang_desc')}
          </Text>
          {/* Language picker toggle — uses pickerRow, NOT infoRow, to avoid flex interference */}
          <TouchableOpacity
            testID="language-picker-settings-btn"
            style={styles.pickerRow}
            onPress={() => setLangPickerOpen(v => !v)}
          >
            <Text style={[styles.pickerKey, { color: colors.text.secondary }]}>{t('sp.lang_label')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.pickerVal, { color: colors.text.primary }]}>
                {SUPPORTED_LANGUAGES.find(l => l.code === currentLang)?.name ?? 'English'}
              </Text>
              <Feather name={langPickerOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.tertiary} />
            </View>
          </TouchableOpacity>
          {langPickerOpen && (
            <View style={[settingsExtStyles.langList, { borderColor: colors.border.subtle, backgroundColor: colors.bg.card }]}>
              {/* maxHeight + ScrollView prevents section from growing 700px when all 15 items render */}
              <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator nestedScrollEnabled>
                {SUPPORTED_LANGUAGES.map(lang => (
                  <TouchableOpacity
                    key={lang.code}
                    testID={`settings-lang-${lang.code}`}
                    style={[
                      settingsExtStyles.langOption,
                      { borderBottomColor: colors.border.subtle },
                      lang.code === currentLang && { backgroundColor: colors.accent + '15' },
                    ]}
                    onPress={() => handleLanguageChange(lang.code)}
                  >
                    <Text style={[styles.pickerKey, { color: colors.text.primary }]}>{lang.name}</Text>
                    {lang.code === currentLang && <Feather name="check" size={14} color={colors.accent} />}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* About the App */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.about_app_section')}</Text>
          <TouchableOpacity
            testID="about-app-btn"
            style={[styles.actionBtn, { backgroundColor: colors.bar.fill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => router.push('/about')}
          >
            <View>
              <Text style={styles.actionBtnTitle}>{t('sp.about_app_btn')}</Text>
              <Text style={styles.actionBtnSub}>{t('sp.about_app_sub')}</Text>
            </View>
            <Feather name="arrow-right" size={16} color="rgba(0,0,0,0.5)" />
          </TouchableOpacity>
          <TouchableOpacity
            testID="re-read-disclaimer-btn"
            style={[styles.importBtn, { backgroundColor: colors.bg.card, borderColor: colors.bar.fill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={handleReReadDisclaimer}
          >
            <View>
              <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>{t('sp.disclaimer_btn')}</Text>
              <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>{t('sp.disclaimer_sub')}</Text>
            </View>
            <Feather name="file-text" size={16} color={colors.bar.fill} />
          </TouchableOpacity>
        </View>

        {/* Rate & Share */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{t('sp.community')}</Text>
          <TouchableOpacity
            testID="rate-app-btn"
            style={[styles.actionBtn, { backgroundColor: '#F59E0B' }]}
            onPress={handleRateApp}
          >
            <Text style={styles.actionBtnTitle}>{t('sp.rate_btn')}</Text>
            <Text style={styles.actionBtnSub}>{t('sp.rate_sub')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="share-app-btn"
            style={[styles.importBtn, { backgroundColor: colors.bg.card, borderColor: colors.bar.fill }]}
            onPress={handleShare}
          >
            <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>{t('sp.share_btn')}</Text>
            <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>{t('sp.share_sub')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* ── Hidden Debug Menu ─────────────────────────────────────────────────
          Activated by tapping the "Version" row 5 times.
          Simulates backup HMAC verification pass/fail for pre-flight diagnostics.
      ──────────────────────────────────────────────────────────────────────── */}
      <Modal
        visible={showDebugMenu}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDebugMenu(false)}
      >
        <View style={debugStyles.overlay}>
          <View style={[debugStyles.sheet, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
            <Text style={[debugStyles.heading, { color: colors.text.primary }]}>
              [DEV] Pre-Flight Diagnostics
            </Text>
            <Text style={[debugStyles.sub, { color: colors.text.secondary }]}>
              Simulates backup HMAC verification result.{'\n'}
              Local wallet is never reset on failure — only a passing backup import overwrites wallet data (to 0, per Zero-Bar Policy).
            </Text>

            {/* Security Audit */}
            <TouchableOpacity
              testID="debug-security-audit-btn"
              style={[debugStyles.btn, { backgroundColor: '#1e3a5f' }]}
              onPress={() => { setShowDebugMenu(false); setShowAudit(true); }}
            >
              <Text style={debugStyles.btnText}>Security Audit — HMAC Ledger</Text>
            </TouchableOpacity>

            {/* Simulate PASS */}
            <TouchableOpacity
              testID="debug-backup-pass-btn"
              style={[debugStyles.btn, { backgroundColor: '#16a34a' }]}
              onPress={() => {
                setShowDebugMenu(false);
                Alert.alert(
                  '[DEBUG] Backup Verification: PASSED',
                  '✅ HMAC integrity check: OK\n\n• Backup file is valid and uncorrupted.\n• Encrypted data decrypted successfully.\n• Local wallet unchanged.\n• Backup copy has 0 Bars (Zero-Bar Policy).\n\nFile would be shared to the OS share sheet.',
                  [{ text: 'OK' }],
                );
              }}
            >
              <Text style={debugStyles.btnText}>Simulate: Verification PASSED</Text>
            </TouchableOpacity>

            {/* Simulate FAIL */}
            <TouchableOpacity
              testID="debug-backup-fail-btn"
              style={[debugStyles.btn, { backgroundColor: '#dc2626' }]}
              onPress={() => {
                setShowDebugMenu(false);
                Alert.alert(
                  '[DEBUG] Backup Verification: FAILED',
                  '❌ HMAC integrity check: FAILED\n\n• Backup file would be deleted.\n• Decryption returned null (corrupted or wrong device key).\n• Local wallet remains unchanged — wallet is NOT reset.\n• User would see an error message and no file is shared.',
                  [{ text: 'OK' }],
                );
              }}
            >
              <Text style={debugStyles.btnText}>Simulate: Verification FAILED</Text>
            </TouchableOpacity>

            {/* Step sensor status */}
            <TouchableOpacity
              testID="debug-sensor-status-btn"
              style={[debugStyles.btn, { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.bar.fill }]}
              onPress={async () => {
                const { checkStepPermission, isStepAvailable } = await import('../../services/stepTrackerService');
                const available = await isStepAvailable();
                const permStatus = await checkStepPermission();
                Alert.alert(
                  '[DEBUG] Pedometer Sensor Status',
                  `Hardware available: ${available ? 'YES' : 'NO (Expo Go / simulator)'}\nPermission status: ${permStatus.toUpperCase()}\nPlatform: ${Platform.OS}\n\nNote: ACTIVITY_RECOGNITION is declared in app.json android.permissions and expo-sensors plugin. Step accumulation starts only after gem\'s step_start_timestamp.`,
                  [{ text: 'OK' }],
                );
              }}
            >
              <Text style={[debugStyles.btnText, { color: colors.bar.fill }]}>Check Sensor / Permission Status</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="debug-close-btn"
              style={[debugStyles.btn, { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border.subtle }]}
              onPress={() => setShowDebugMenu(false)}
            >
              <Text style={[debugStyles.btnText, { color: colors.text.secondary }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <SecurityAuditScreen visible={showAudit} onClose={() => setShowAudit(false)} />

    </SafeAreaView>
  );
}

const settingsExtStyles = StyleSheet.create({
  langList: {
    borderRadius: 10, borderWidth: 1, overflow: 'hidden', marginTop: 4,
  },
  langOption: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: 20, gap: 20, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  section: { borderRadius: 16, padding: 20, borderWidth: 1, gap: 12 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600' },
  sectionDesc: { fontSize: 13, lineHeight: 19 },
  refreshText: { fontSize: 12, fontWeight: '600' },
  webNote: { borderRadius: 8, borderWidth: 1, padding: 12 },
  alarmRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  alarmInfo: { flex: 1, gap: 2 },
  alarmGemName: { fontSize: 14, fontWeight: '600' },
  alarmTime: { fontSize: 12 },
  cancelAlarmBtn: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  cancelAlarmText: { fontSize: 12, fontWeight: '600' },
  actionBtn: { borderRadius: 12, padding: 16 },
  actionBtnTitle: { color: '#000', fontWeight: '700', fontSize: 15 },
  actionBtnSub: { color: 'rgba(0,0,0,0.6)', fontSize: 12, marginTop: 2 },
  importBtn: { borderRadius: 12, padding: 16, borderWidth: 1.5 },
  importBtnTitle: { fontWeight: '700', fontSize: 15 },
  importBtnSub: { fontSize: 12, marginTop: 2 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, gap: 8 },
  infoKey: { fontSize: 13, flex: 1 },
  infoVal: { fontSize: 13, fontWeight: '600', flex: 1, textAlign: 'right' },
  // Language picker uses its own row style — no flex on children to avoid layout interference
  pickerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  pickerKey: { fontSize: 13 },
  pickerVal: { fontSize: 13, fontWeight: '600' },
});


const debugStyles = StyleSheet.create({
  overlay: {
    flex: 1, justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderWidth: 1, padding: 24, gap: 12,
    paddingBottom: 36,
  },
  heading: {
    fontSize: 16, fontWeight: '800', letterSpacing: 0.4,
    fontFamily: 'monospace',
  },
  sub: {
    fontSize: 12, lineHeight: 18,
  },
  btn: {
    borderRadius: 12, padding: 14, alignItems: 'center',
  },
  btnText: {
    color: '#fff', fontWeight: '700', fontSize: 14,
  },
});
