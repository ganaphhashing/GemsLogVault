import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from '../store/AppContext';

export default function RootLayout() {
  return (
    <AppProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#050505' } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="gem/[gemId]" />
        <Stack.Screen name="gem/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="house/[houseId]/report" />
      </Stack>
    </AppProvider>
  );
}
