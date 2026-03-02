import { Tabs } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { useThemeColors } from '../../hooks/useThemeColors';

function TabIcon({ emoji, label, focused, colors }: { emoji: string; label: string; focused: boolean; colors: ReturnType<typeof useThemeColors> }) {
  return (
    <View style={styles.tabIcon}>
      <Text style={styles.tabEmoji}>{emoji}</Text>
      <Text style={[styles.tabLabel, { color: focused ? colors.bar.fill : colors.text.tertiary }]}>{label}</Text>
    </View>
  );
}

export default function TabsLayout() {
  const colors = useThemeColors();
  
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: [styles.tabBar, { backgroundColor: colors.bg.secondary, borderTopColor: colors.border.subtle }],
        tabBarActiveTintColor: colors.bar.fill,
        tabBarInactiveTintColor: colors.text.tertiary,
        tabBarShowLabel: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon emoji="🏠" label="Houses" focused={focused} colors={colors} />,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon emoji="💎" label="Wallet" focused={focused} colors={colors} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon emoji="⚙️" label="Settings" focused={focused} colors={colors} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    borderTopWidth: 1,
    height: 70,
    paddingBottom: 10,
  },
  tabIcon: { alignItems: 'center', gap: 2, paddingTop: 4 },
  tabEmoji: { fontSize: 20 },
  tabLabel: { fontSize: 10, fontWeight: '600' },
});
