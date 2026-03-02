import React from 'react';
import { View, StyleSheet } from 'react-native';

interface EmptyHouseIconProps {
  size?: number;
  color?: string;
}

export default function EmptyHouseIcon({ size = 120, color = '#71717A' }: EmptyHouseIconProps) {
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
          {/* Roof */}
          <path d="M10 45 L50 15 L90 45" />
          {/* House body */}
          <path d="M20 45 L20 85 L80 85 L80 45" />
          {/* Door */}
          <path d="M42 85 L42 60 L58 60 L58 85" />
          {/* Door knob */}
          <path d="M54 72 L54 73" strokeWidth={2} />
          {/* Left window */}
          <path d="M26 55 L26 70 L36 70 L36 55 Z" />
          <path d="M31 55 L31 70" />
          <path d="M26 62.5 L36 62.5" />
          {/* Right window */}
          <path d="M64 55 L64 70 L74 70 L74 55 Z" />
          <path d="M69 55 L69 70" />
          <path d="M64 62.5 L74 62.5" />
          {/* Chimney */}
          <path d="M70 25 L70 38 L78 38 L78 30" />
        </g>
      </svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
