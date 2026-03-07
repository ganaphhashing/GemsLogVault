import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

interface Props {
  label: string;
  holdMs?: number;
  color: string;
  onHoldComplete: () => void;
  textColor?: string;
  testID?: string;
}

export default function HoldButton({
  label, holdMs = 1500, color, onHoldComplete, textColor = '#fff', testID,
}: Props) {
  const [progress, setProgress] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval>>();
  const startTime = useRef(0);

  const startHold = () => {
    startTime.current = Date.now();
    intervalRef.current = setInterval(() => {
      const p = Math.min((Date.now() - startTime.current) / holdMs, 1);
      setProgress(p);
      if (p >= 1) {
        clearInterval(intervalRef.current!);
        setProgress(0);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onHoldComplete();
      }
    }, 32);
  };

  const cancelHold = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setProgress(0);
  };

  return (
    <TouchableOpacity
      testID={testID}
      onPressIn={startHold}
      onPressOut={cancelHold}
      activeOpacity={0.85}
      style={[styles.btn, { borderColor: color }]}
    >
      {/* Fill bar overlay — fills left to right during hold */}
      {progress > 0 && (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.fillOverlay,
            { width: `${progress * 100}%`, backgroundColor: color + '35', borderRadius: 10 },
          ]}
        />
      )}
      <Text style={[styles.label, { color: progress > 0 ? color : textColor }]} numberOfLines={1}>
        {label}
      </Text>
      {/* Bottom progress bar */}
      {progress > 0 && (
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${progress * 100}%`, backgroundColor: color }]} />
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 44,
    flex: 1,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 10,
  },
  fillOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  barTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  barFill: {
    height: 3,
    borderRadius: 2,
  },
});
