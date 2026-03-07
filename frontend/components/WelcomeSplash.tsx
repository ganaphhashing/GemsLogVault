import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, StyleSheet } from 'react-native';

const TAGLINE = 'Your Life, Your Gems, Your Logs\nremain private with you.';
const KEYWORDS = ['Organise', 'Schedule', 'Log', 'Track', 'Analyse'] as const;
const KEYWORD_COLORS = ['#FF6B6B', '#FFD93D', '#6BCB77', '#4D96FF', '#FF6BFF'];

interface Props { onDone: () => void; }

export default function WelcomeSplash({ onDone }: Props) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const taglineScale = useRef(new Animated.Value(0.88)).current;

  // Declare refs individually (hooks must not be inside loops/callbacks)
  const kw0opacity = useRef(new Animated.Value(0)).current;
  const kw0ty = useRef(new Animated.Value(36)).current;
  const kw1opacity = useRef(new Animated.Value(0)).current;
  const kw1ty = useRef(new Animated.Value(36)).current;
  const kw2opacity = useRef(new Animated.Value(0)).current;
  const kw2ty = useRef(new Animated.Value(36)).current;
  const kw3opacity = useRef(new Animated.Value(0)).current;
  const kw3ty = useRef(new Animated.Value(36)).current;
  const kw4opacity = useRef(new Animated.Value(0)).current;
  const kw4ty = useRef(new Animated.Value(36)).current;

  const kwAnims = [
    { opacity: kw0opacity, ty: kw0ty },
    { opacity: kw1opacity, ty: kw1ty },
    { opacity: kw2opacity, ty: kw2ty },
    { opacity: kw3opacity, ty: kw3ty },
    { opacity: kw4opacity, ty: kw4ty },
  ];

  useEffect(() => {
    // Step 1: Tagline fades in with scale
    Animated.parallel([
      Animated.timing(taglineOpacity, { toValue: 1, duration: 550, useNativeDriver: false }),
      Animated.timing(taglineScale, { toValue: 1, duration: 550, useNativeDriver: false }),
    ]).start();

    // Step 2: Keywords fly in — staggered timing using delays
    kwAnims.forEach((kw, i) => {
      const delay = 480 + i * 160;
      Animated.parallel([
        Animated.timing(kw.opacity, { toValue: 1, duration: 340, delay, useNativeDriver: false }),
        Animated.timing(kw.ty, { toValue: 0, duration: 340, delay, useNativeDriver: false }),
      ]).start();
    });

    // Step 3: Fade out entire splash after 2.4 seconds
    const timer = setTimeout(() => {
      Animated.timing(containerOpacity, {
        toValue: 0, duration: 380, useNativeDriver: false,
      }).start(() => onDone());
    }, 2400);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Animated.View style={[styles.container, { opacity: containerOpacity }]}>
      {/* Decorative circles */}
      <View style={styles.decor1} />
      <View style={styles.decor2} />

      {/* Logo diamond */}
      <View style={styles.logoBox}>
        <Text style={styles.logoIcon}>◆</Text>
      </View>

      {/* App name with golden gradient text */}
      <Text style={styles.appName}>
        <Text style={{ color: '#B8860B' }}>Gems</Text>
        <Text style={{ color: '#1A1A1A' }}>Log</Text>
        <Text style={{ color: '#92400E' }}>Vault</Text>
      </Text>

      {/* Privacy tagline — dark amber */}
      <Animated.Text style={[styles.tagline, { opacity: taglineOpacity, transform: [{ scale: taglineScale }] }]}>
        {TAGLINE}
      </Animated.Text>

      {/* Flying keywords */}
      <View style={styles.kwRow}>
        {KEYWORDS.map((word, i) => (
          <Animated.Text
            key={word}
            style={[
              styles.keyword,
              { color: KEYWORD_COLORS[i], opacity: kwAnims[i].opacity, transform: [{ translateY: kwAnims[i].ty }] },
            ]}
          >
            {word}
          </Animated.Text>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFF8E1',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    gap: 24,
    paddingHorizontal: 32,
  },
  decor1: {
    position: 'absolute', top: -60, right: -80,
    width: 260, height: 260, borderRadius: 130,
    backgroundColor: '#B8860B18',
  },
  decor2: {
    position: 'absolute', bottom: -80, left: -60,
    width: 200, height: 200, borderRadius: 100,
    backgroundColor: '#92400E0A',
  },
  logoBox: {
    width: 64, height: 64, borderRadius: 16,
    backgroundColor: '#B8860B22',
    borderWidth: 1.5, borderColor: '#B8860B55',
    alignItems: 'center', justifyContent: 'center',
  },
  logoIcon: { fontSize: 28, color: '#B8860B' },
  appName: { fontSize: 34, fontWeight: '900', letterSpacing: -0.5 },
  tagline: {
    fontSize: 15, fontWeight: '700',
    color: '#92400E', textAlign: 'center', lineHeight: 23, letterSpacing: 0.2,
  },
  kwRow: {
    flexDirection: 'row', flexWrap: 'wrap',
    justifyContent: 'center', gap: 10, paddingTop: 4,
  },
  keyword: { fontSize: 19, fontWeight: '900', letterSpacing: 0.3 },
});
