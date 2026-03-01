import React, { useRef, useState } from 'react';
import { Animated, Pressable, View, Text, StyleSheet, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';

interface Props {
  label: string;
  color: string;
  onActivate: () => void;
  style?: ViewStyle;
  testID?: string;
}

export default function HoldButton({ label, color, onActivate, style, testID }: Props) {
  const [progress, setProgress] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startRef = useRef<number>(0);
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    startRef.current = Date.now();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.spring(scale, { toValue: 0.96, useNativeDriver: true }).start();
    intervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const p = Math.min(elapsed / 3000, 1);
      setProgress(p);
      if (p >= 1) {
        clearInterval(intervalRef.current!);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onActivate();
        setProgress(0);
      }
    }, 50);
  };

  const handlePressOut = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setProgress(0);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start();
  };

  const radius = 14;
  const circ = 2 * Math.PI * radius;
  const strokeDash = circ * (1 - progress);

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        testID={testID}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.btn, { borderColor: color }]}
      >
        {progress > 0 && (
          <View style={[StyleSheet.absoluteFill, styles.ring]}>
            <View style={[styles.arc, { borderColor: color, opacity: progress }]} />
          </View>
        )}
        <Text style={[styles.label, { color }]}>{label}</Text>
        {progress > 0 && (
          <Text style={[styles.hint, { color }]}>{Math.round(progress * 3)}s</Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 80,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  label: { fontSize: 13, fontWeight: '600', letterSpacing: 0.4 },
  hint: { fontSize: 10, opacity: 0.7, marginTop: 2 },
  ring: { borderRadius: 10 },
  arc: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 10, borderWidth: 2 },
});
