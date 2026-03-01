import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Pattern, Rect, Circle, Line, Path } from 'react-native-svg';
import { THEMES, GemTheme, TextureType } from '../../constants/Themes';

interface Props {
  themeIndex: number;
  style?: ViewStyle;
  children: React.ReactNode;
}

function TextureOverlay({ type, accent }: { type: TextureType; accent: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        {type === 'mesh' && (
          <Pattern id="mesh" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
            <Line x1="0" y1="0" x2="20" y2="0" stroke={accent} strokeWidth="0.5" strokeOpacity="0.12" />
            <Line x1="0" y1="0" x2="0" y2="20" stroke={accent} strokeWidth="0.5" strokeOpacity="0.12" />
          </Pattern>
        )}
        {type === 'dots' && (
          <Pattern id="dots" x="0" y="0" width="12" height="12" patternUnits="userSpaceOnUse">
            <Circle cx="6" cy="6" r="1" fill={accent} fillOpacity="0.15" />
          </Pattern>
        )}
        {type === 'pinstripe' && (
          <Pattern id="pinstripe" x="0" y="0" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1="0" y1="0" x2="0" y2="8" stroke={accent} strokeWidth="0.5" strokeOpacity="0.13" />
          </Pattern>
        )}
        {type === 'crosshatch' && (
          <Pattern id="crosshatch" x="0" y="0" width="12" height="12" patternUnits="userSpaceOnUse">
            <Line x1="0" y1="0" x2="12" y2="12" stroke={accent} strokeWidth="0.4" strokeOpacity="0.12" />
            <Line x1="12" y1="0" x2="0" y2="12" stroke={accent} strokeWidth="0.4" strokeOpacity="0.12" />
          </Pattern>
        )}
        {type === 'hexagon' && (
          <Pattern id="hexagon" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
            <Path d="M10 2 L18 6 L18 14 L10 18 L2 14 L2 6 Z" fill="none" stroke={accent} strokeWidth="0.5" strokeOpacity="0.13" />
          </Pattern>
        )}
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${type})`} />
    </Svg>
  );
}

export default function GradientCard({ themeIndex, style, children }: Props) {
  const theme: GemTheme = THEMES[themeIndex] ?? THEMES[0];
  return (
    <View style={[styles.container, style]}>
      <LinearGradient
        colors={[theme.gradientStart, theme.gradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <TextureOverlay type={theme.texture} accent={theme.accent} />
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  content: { flex: 1 },
});
