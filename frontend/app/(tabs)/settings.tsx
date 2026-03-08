import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, Alert, StyleSheet, SafeAreaView,
  ScrollView, ActivityIndicator, Platform, Share, Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { useTranslation } from 'react-i18next';
import i18n, { SUPPORTED_LANGUAGES, type LanguageCode, changeLanguage } from '../../i18n/index';
import { exportBackup, importBackup } from '../../services/backup';
import { getHouses, getGems, getLastLogDates } from '../../services/database';
import { isGemOverdue } from '../../utils/overdueUtils';
import { useThemeColors } from '../../hooks/useThemeColors';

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
const LANG_KEY    = 'app_language';

// App Store / Play Store URLs — update with real links before publishing
const STORE_URL_IOS = 'https://apps.apple.com/app/gemslogvault/id0000000000';
const STORE_URL_ANDROID = 'market://details?id=com.gemslogvault';
const STORE_URL_ANDROID_WEB = 'https://play.google.com/store/apps/details?id=com.gemslogvault';

// ── Scheduled Alarms Section ──────────────────────────────────────────────────
interface ScheduledAlarm { id: string; gemName: string; scheduledAt: string; }

function ScheduledAlarmsSection({ colors }: { colors: any }) {
  const [alarms, setAlarms] = useState<ScheduledAlarm[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAlarms = async () => {
    setLoading(true);
    if (Platform.OS === 'web') { setLoading(false); return; }
    const N = await getNotifications();
    if (!N) { setLoading(false); return; }
    try {
      const scheduled = await N.getAllScheduledNotificationsAsync();
      setAlarms(scheduled.map(n => {
        const trigger = n.trigger as any;
        const dateVal = trigger?.date ?? trigger?.value ?? 0;
        const dateMs = dateVal instanceof Date ? dateVal.getTime() : typeof dateVal === 'number' ? dateVal * 1000 : 0;
        return {
          id: n.identifier,
          gemName: (n.content.title ?? '').replace('Gem Reminder: ', '') || 'Unknown Gem',
          scheduledAt: dateMs > 0
            ? new Date(dateMs).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
            : 'Scheduled',
        };
      }));
    } catch { setAlarms([]); }
    setLoading(false);
  };

  useEffect(() => { loadAlarms(); }, []);

  const cancelAlarm = async (id: string) => {
    const N = await getNotifications();
    if (!N) return;
    Alert.alert('Cancel Alarm', `Cancel this gem alarm?`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel Alarm', style: 'destructive', onPress: async () => {
        await N.cancelScheduledNotificationAsync(id);
        setAlarms(prev => prev.filter(a => a.id !== id));
      }},
    ]);
  };

  return (
    <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Scheduled Alarms</Text>
        {Platform.OS !== 'web' && (
          <TouchableOpacity onPress={loadAlarms} testID="refresh-alarms-btn">
            <Text style={[styles.refreshText, { color: colors.accent }]}>Refresh</Text>
          </TouchableOpacity>
        )}
      </View>

      {Platform.OS === 'web' ? (
        <View style={[styles.webNote, { backgroundColor: colors.accent + '15', borderColor: colors.accent + '40' }]}>
          <Text style={[styles.sectionDesc, { color: colors.text.secondary }]}>
            Alarm scheduling is active on mobile devices. Open GemsLogVault on your iOS/Android device to view and manage scheduled gem notifications.
          </Text>
        </View>
      ) : loading ? (
        <ActivityIndicator size="small" color={colors.accent} style={{ marginVertical: 12 }} />
      ) : alarms.length === 0 ? (
        <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
          No alarms scheduled. Enable alarms on your gems to receive notifications.
        </Text>
      ) : (
        alarms.map(alarm => (
          <View key={alarm.id} style={[styles.alarmRow, { borderColor: colors.border.base }]}>
            <View style={styles.alarmInfo}>
              <Text style={[styles.alarmGemName, { color: colors.text.primary }]}>{alarm.gemName}</Text>
              <Text style={[styles.alarmTime, { color: colors.text.tertiary }]}>{alarm.scheduledAt}</Text>
            </View>
            <TouchableOpacity
              testID={`cancel-alarm-${alarm.id}`}
              style={[styles.cancelAlarmBtn, { borderColor: colors.status.error }]}
              onPress={() => cancelAlarm(alarm.id)}
            >
              <Text style={[styles.cancelAlarmText, { color: colors.status.error }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ))
      )}
    </View>
  );
}

// ── Main Settings Screen ───────────────────────────────────────────────────────
export default function SettingsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [overdueCount, setOverdueCount] = useState<number | null>(null);
  const [currentLang, setCurrentLang] = useState<LanguageCode>('en');
  const [langPickerOpen, setLangPickerOpen] = useState(false);

  // Load persisted language on mount
  useEffect(() => {
    SecureStore.getItemAsync(LANG_KEY).then(code => {
      if (code) {
        setCurrentLang(code as LanguageCode);
        // Just update the state, don't change language again - it's already initialized
      }
    }).catch(() => {});
  }, []);

  const handleLanguageChange = async (code: LanguageCode) => {
    setCurrentLang(code);
    setLangPickerOpen(false);
    try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* web */ }
    // Use the new changeLanguage function which handles RTL and reload
    await changeLanguage(code);
  };

  const handleReReadDisclaimer = () => {
    Alert.alert(
      'Re-read Disclaimer',
      'This will show the full Legal Disclaimer & Terms of Use. Your acceptance will be reset and you will need to agree again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Show Disclaimer', onPress: async () => {
            try { await SecureStore.deleteItemAsync(CONSENT_KEY); } catch { /* web */ }
            Alert.alert('Disclaimer Reset', 'The disclaimer will appear the next time you restart the app.');
          }
        },
      ]
    );
  };

  useEffect(() => {
    const loadOverdue = async () => {
      try {
        const houses = await getHouses();
        let count = 0;
        for (const house of houses) {
          const gems = await getGems(house.id);
          const ids = gems.filter(g => g.status === 'active').map(g => g.id);
          const dates = await getLastLogDates(ids);
          for (const gem of gems) {
            if (gem.status === 'active' && isGemOverdue(gem, dates[gem.id] ?? null)) count++;
          }
        }
        setOverdueCount(count);
      } catch { setOverdueCount(0); }
    };
    loadOverdue();
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const result = await exportBackup();
      Alert.alert(result.success ? '✓ Exported' : 'Export Failed', result.message);
    } finally { setExporting(false); }
  };

  const handleImport = () => {
    Alert.alert(
      'Restore Backup',
      'This will REPLACE all current data. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Import', onPress: async () => {
            setImporting(true);
            try {
              const result = await importBackup();
              Alert.alert(result.success ? '✓ Restored' : 'Import Failed', result.message);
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
        title: 'GemsLogVault — Private Life Ledger',
        message: `I use GemsLogVault to privately organise, schedule, log and track my financial life events — all stored locally with zero cloud. Try it!\n\n${STORE_URL_ANDROID_WEB}`,
      });
    } catch { /* cancelled */ }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text.primary }]}>Settings</Text>

        {/* Eagle's View */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Eagle's View</Text>
          <View style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>Total Overdue Actions</Text>
            <Text style={[
              styles.infoVal,
              { color: overdueCount !== null && overdueCount > 0 ? colors.status.error : colors.text.primary },
            ]}>
              {overdueCount === null ? '…' : overdueCount}
            </Text>
          </View>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            Active gems that have missed their scheduled logging cycle across all houses.
          </Text>
        </View>

        {/* Scheduled Alarms */}
        <ScheduledAlarmsSection colors={colors} />

        {/* Backup Section */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Local Backup</Text>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            Your data is encrypted with your device fingerprint (AES-256). Backups are tied to this device only.
            The 72-hour freshness rule ensures only recent backups can be restored.
          </Text>
          <TouchableOpacity
            testID="export-backup-btn"
            style={[styles.actionBtn, { backgroundColor: colors.bar.fill }]}
            onPress={handleExport}
            disabled={exporting}
          >
            {exporting ? <ActivityIndicator color="#000" /> : (
              <View>
                <Text style={styles.actionBtnTitle}>Export .glv Backup</Text>
                <Text style={styles.actionBtnSub}>Save encrypted backup to your device</Text>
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
                <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>Import .glv Backup</Text>
                <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>Restore from a backup file (≤ 72h old)</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Security Section */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Security & Privacy</Text>
          {[
            ['Storage', 'SQLite — Local only'],
            ['Encryption', 'AES-256 (Device Fingerprint)'],
            ['Integrity', 'HMAC-SHA256 signing'],
            ['FIFO Purge', '3-year rolling window'],
            ['Cloud Sync', 'None — Zero cloud'],
            ['Analytics', 'None — Zero telemetry'],
          ].map(([k, v]) => (
            <View key={k} style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.infoKey, { color: colors.text.secondary }]}>{k}</Text>
              <Text style={[styles.infoVal, { color: colors.text.primary }]}>{v}</Text>
            </View>
          ))}
        </View>

        {/* App Info */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>About</Text>
          {[
            ['App', 'GemsLogVault'],
            ['Version', '1.0.0'],
            ['Houses', 'Up to 15'],
            ['Gems/House', 'Up to 50'],
          ].map(([k, v]) => (
            <View key={k} style={[styles.infoRow, { borderBottomColor: colors.border.subtle }]}>
              <Text style={[styles.infoKey, { color: colors.text.secondary }]}>{k}</Text>
              <Text style={[styles.infoVal, { color: colors.text.primary }]}>{v}</Text>
            </View>
          ))}
        </View>

        {/* Language & Region */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Language & Region</Text>
          <Text style={[styles.sectionDesc, { color: colors.text.tertiary }]}>
            Select your preferred language. Arabic (العربية) uses right-to-left layout.
          </Text>
          <TouchableOpacity
            testID="language-picker-settings-btn"
            style={[styles.infoRow, { borderBottomColor: 'transparent' }]}
            onPress={() => setLangPickerOpen(v => !v)}
          >
            <Text style={[styles.infoKey, { color: colors.text.secondary }]}>App Language</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.infoVal, { color: colors.text.primary }]}>
                {SUPPORTED_LANGUAGES.find(l => l.code === currentLang)?.name ?? 'English'}
              </Text>
              <Feather name={langPickerOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.tertiary} />
            </View>
          </TouchableOpacity>
          {langPickerOpen && (
            <View style={[settingsExtStyles.langList, { borderColor: colors.border.subtle, backgroundColor: colors.bg.card }]}>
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
                  <Text style={[styles.infoKey, { color: colors.text.primary }]}>{lang.name}</Text>
                  {lang.code === currentLang && <Feather name="check" size={14} color={colors.accent} />}
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* About the App */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>About the App</Text>
          <TouchableOpacity
            testID="about-app-btn"
            style={[styles.actionBtn, { backgroundColor: colors.bar.fill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => router.push('/about')}
          >
            <View>
              <Text style={styles.actionBtnTitle}>About This App</Text>
              <Text style={styles.actionBtnSub}>Philosophy, features & privacy</Text>
            </View>
            <Feather name="arrow-right" size={16} color="rgba(0,0,0,0.5)" />
          </TouchableOpacity>
          <TouchableOpacity
            testID="re-read-disclaimer-btn"
            style={[styles.importBtn, { backgroundColor: colors.bg.card, borderColor: colors.bar.fill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={handleReReadDisclaimer}
          >
            <View>
              <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>Re-read Disclaimer</Text>
              <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>View legal terms of use again</Text>
            </View>
            <Feather name="file-text" size={16} color={colors.bar.fill} />
          </TouchableOpacity>
        </View>

        {/* Rate & Share */}
        <View style={[styles.section, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>Community</Text>
          <TouchableOpacity
            testID="rate-app-btn"
            style={[styles.actionBtn, { backgroundColor: '#F59E0B' }]}
            onPress={handleRateApp}
          >
            <Text style={styles.actionBtnTitle}>Rate / Give Feedback in Store</Text>
            <Text style={styles.actionBtnSub}>Opens App Store or Google Play directly</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="share-app-btn"
            style={[styles.importBtn, { backgroundColor: colors.bg.card, borderColor: colors.bar.fill }]}
            onPress={handleShare}
          >
            <Text style={[styles.importBtnTitle, { color: colors.bar.fill }]}>Share App</Text>
            <Text style={[styles.importBtnSub, { color: colors.text.tertiary }]}>Invite friends to try GemsLogVault</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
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
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1 },
  infoKey: { fontSize: 13 },
  infoVal: { fontSize: 13, fontWeight: '600' },
});
