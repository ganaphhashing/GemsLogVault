import React from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Circle } from 'react-native-svg';

interface Props {
  data: number[];   // amounts, newest last (up to 90 points)
  accent: string;
  width: number;
  height?: number;
}

const DEFAULT_H = 28;

export default function MiniTrendLine({ data, accent, width, height = DEFAULT_H }: Props) {
  if (data.length < 2) return <View style={{ width, height }} />;

  const pts = data.slice(-30); // show last 30 data points
  const max = Math.max(...pts, 0.01);
  const min = Math.min(...pts, 0);
  const range = max - min || 1;

  const stepX = width / (pts.length - 1);
  const points = pts.map((v, i) => {
    const x = i * stepX;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  // last point coordinates for the dot
  const lastPt = pts[pts.length - 1];
  const lastX = (pts.length - 1) * stepX;
  const lastY = height - ((lastPt - min) / range) * (height - 4) - 2;

  return (
    <View testID="mini-trend-line" style={{ width, height }}>
      <Svg width={width} height={height}>
        <Polyline
          points={points}
          fill="none"
          stroke={accent}
          strokeWidth={1.5}
          strokeOpacity={0.7}
          strokeDasharray="3,3"
        />
        <Circle
          cx={lastX}
          cy={lastY}
          r={2.5}
          fill={accent}
          fillOpacity={0.9}
        />
      </Svg>
    </View>
  );
}
