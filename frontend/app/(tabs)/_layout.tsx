import { Tabs } from 'expo-router';
import { View, Text, StyleSheet, Dimensions, Platform } from 'react-native';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useRouter } from 'expo-router';

type FeatherIconName = React.ComponentProps<typeof Feather>['name'];

// Relative font size: ~12px on a 375px screen, scales proportionally
const TAB_LABEL_SIZE = Math.max(11, Math.round(Dimensions.get('window').width / 32));

function TabIcon({ icon, label, focused, colors }: {
  icon: FeatherIconName;
  label: string;
  focused: boolean;
  colors: ReturnType<typeof useThemeColors>;
}) {
  const iconColor = focused ? colors.bar.fill : colors.text.tertiary;
  return (
    <View style={styles.tabIcon}>
      <Feather name={icon} size={22} color={iconColor} />
      <Text
        style={[styles.tabLabel, { color: iconColor }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {label}
      </Text>
    </View>
  );
}

export default function TabsLayout() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const router = useRouter();

  // Deep-link handler + auto-reschedule on delivery
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let responseSub: any;
    let receivedSub: any;
    const setup = async () => {
      try {
        const N = await import('expo-notifications');
        // Tap handler: open gem detail
        responseSub = N.addNotificationResponseReceivedListener((response) => {
          const data = response?.notification?.request?.content?.data as any;
          if (data?.action === 'OPEN_GEM' && data?.gemDbId) {
            router.push(`/gem/${data.gemDbId}` as any);
          }
        });
        // When any gem notification arrives (even in background), requeue ALL
        // active gems so daily/weekly/recurring alarms keep firing.
        receivedSub = N.addNotificationReceivedListener(async () => {
          try {
            const { rescheduleAllActiveGems } = await import('../../services/alarmService');
            await rescheduleAllActiveGems();
          } catch { /* ignore */ }
        });
      } catch { /* expo-notifications not available */ }
    };
    setup();
    return () => {
      responseSub?.remove?.();
      receivedSub?.remove?.();
    };
  }, [router]);

  // Proper bottom padding: use the larger of safe area or minimum padding
  const bottomPadding = Math.max(insets.bottom, 16);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: [
          styles.tabBar,
          {
            backgroundColor: colors.bg.secondary,
            borderTopColor: colors.border.subtle,
            height: 60 + bottomPadding,
            paddingBottom: bottomPadding,
            paddingTop: 8,
          },
        ],
        tabBarActiveTintColor: colors.bar.fill,
        tabBarInactiveTintColor: colors.text.tertiary,
        tabBarShowLabel: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="home" label={t('nav.houses')} focused={focused} colors={colors} />,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="credit-card" label={t('nav.wallet')} focused={focused} colors={colors} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="settings" label={t('nav.settings')} focused={focused} colors={colors} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    borderTopWidth: 1,
  },
  tabIcon: { alignItems: 'center', gap: 3, paddingTop: 6, minWidth: 72, width: Dimensions.get('window').width / 3 - 16 },
  tabLabel: { fontWeight: '600', letterSpacing: 0.2, fontSize: 11 },
});
