import React from 'react';
import Svg, { Path, G } from 'react-native-svg';

interface EmptyHouseIconProps {
  size?: number;
  color?: string;
}

export default function EmptyHouseIcon({ size = 120, color = '#71717A' }: EmptyHouseIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <G stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        {/* Roof */}
        <Path d="M10 45 L50 15 L90 45" />
        {/* House body */}
        <Path d="M20 45 L20 85 L80 85 L80 45" />
        {/* Door */}
        <Path d="M42 85 L42 60 L58 60 L58 85" />
        {/* Door knob */}
        <Path d="M54 72 L54 73" strokeWidth={2} />
        {/* Left window */}
        <Path d="M26 55 L26 70 L36 70 L36 55 Z" />
        <Path d="M31 55 L31 70" />
        <Path d="M26 62.5 L36 62.5" />
        {/* Right window */}
        <Path d="M64 55 L64 70 L74 70 L74 55 Z" />
        <Path d="M69 55 L69 70" />
        <Path d="M64 62.5 L74 62.5" />
        {/* Chimney */}
        <Path d="M70 25 L70 38 L78 38 L78 30" />
      </G>
    </Svg>
  );
}
