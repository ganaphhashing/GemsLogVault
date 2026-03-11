import React from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Circle, Line } from 'react-native-svg';

interface Props {
  data: number[];            // daily totals oldest→newest (up to 90 days)
  accent: string;
  width: number;
  height?: number;
  baselineValue?: number;   // planned amount — drawn as dashed horizontal
}

const DEFAULT_H = 28;
const GOLD_SOLID   = '#D4A843';
const GOLD_DASHED  = 'rgba(212,168,67,0.55)';

export default function MiniTrendLine({ data, accent, width, height = DEFAULT_H, baselineValue }: Props) {
  if (data.length < 2) return <View style={{ width, height }} />;

  const pts = data.slice(-90);
  // 20% headroom so baseline never sits at the very top edge
  const dataMax = Math.max(...pts, baselineValue ?? 0, 0.01);
  const maxVal  = dataMax * 1.20;
  const minVal  = 0; // always start from zero for clean look
  const range   = maxVal - minVal || 1;

  const PAD = 2;
  const usableH = height - PAD * 2;
  const stepX = width / (pts.length - 1);

  // Compute baseline Y
  const baselineY = baselineValue != null
    ? (height - PAD) - ((baselineValue - minVal) / range) * usableH
    : null;

  // Build polyline points, nudging actual upward when equal to baseline
  const NUDGE = 1.5; // px upward nudge
  const polyPoints = pts.map((v, i) => {
    const x = i * stepX;
    let y = (height - PAD) - ((v - minVal) / range) * usableH;
    // Nudge above baseline when nearly identical
    if (baselineY != null && y >= baselineY - NUDGE) {
      y = baselineY - NUDGE;
    }
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  // last non-zero point for dot
  const lastIdx = pts.length - 1;
  const lastPtVal = pts[lastIdx];
  let lastY = (height - PAD) - ((lastPtVal - minVal) / range) * usableH;
  if (baselineY != null && lastY >= baselineY - NUDGE) lastY = baselineY - NUDGE;

  return (
    <View testID="mini-trend-line" style={{ width, height }}>
      <Svg width={width} height={height}>
        {/* Baseline — dashed horizontal golden line */}
        {baselineY != null && baselineValue != null && baselineValue > 0 && (
          <Line
            x1={0} y1={baselineY}
            x2={width} y2={baselineY}
            stroke={GOLD_DASHED}
            strokeWidth={1}
            strokeDasharray="4,3"
          />
        )}
        {/* Actual trendline — solid golden */}
        <Polyline
          points={polyPoints}
          fill="none"
          stroke={GOLD_SOLID}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Last point dot */}
        {lastPtVal > 0 && (
          <Circle cx={(lastIdx * stepX).toFixed(1)} cy={lastY.toFixed(1)} r={2} fill={GOLD_SOLID} />
        )}
      </Svg>
    </View>
  );
}
