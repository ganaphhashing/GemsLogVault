import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, useCallback } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppProvider } from '../store/AppContext';
import WelcomeSplash from '../components/WelcomeSplash';

export default function RootLayout() {
  const scheme = useColorScheme();
  const bgColor = scheme === 'light' ? '#F4F4F5' : '#050505';
  const [showSplash, setShowSplash] = useState(true);
  const hideSplash = useCallback(() => setShowSplash(false), []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProvider>
        <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bgColor } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="gem/[gemId]" />
          <Stack.Screen name="gem/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="gem/review" options={{ presentation: 'modal' }} />
          <Stack.Screen name="house/[houseId]/report" />
        </Stack>
        {showSplash && <WelcomeSplash onDone={hideSplash} />}
      </AppProvider>
    </GestureHandlerRootView>
  );
}
