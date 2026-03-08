import { Tabs } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useThemeColors } from '../../hooks/useThemeColors';

type FeatherIconName = React.ComponentProps<typeof Feather>['name'];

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
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </View>
  );
}

export default function TabsLayout() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();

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
          tabBarIcon: ({ focused }) => <TabIcon icon="home" label="Houses" focused={focused} colors={colors} />,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="credit-card" label="Wallet" focused={focused} colors={colors} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="settings" label="Settings" focused={focused} colors={colors} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    borderTopWidth: 1,
  },
  tabIcon: { alignItems: 'center', gap: 3, paddingTop: 6 },
  tabLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.2 },
});
