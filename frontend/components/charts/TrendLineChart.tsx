import React from 'react';
import { View } from 'react-native';
import Svg, {
  Path, Defs, LinearGradient as SvgGradient, Stop, Line, Circle
} from 'react-native-svg';

interface Props {
  data: number[];   // 30 values
  accent: string;
  width: number;
  /** If provided, render a dashed horizontal baseline at this value */
  baselineValue?: number;
}

const CHART_H = 72;
const PAD_V = 8;
const INNER_H = CHART_H - PAD_V * 2;

export default function TrendLineChart({ data, accent, width, baselineValue }: Props) {
  const count = data.length;
  if (count < 2) return null;

  // If baseline is provided, include it in the scale so it's always visible
  // Add 20% headroom so the baseline never sits flush at the top of the chart
  const dataMax = Math.max(...data, baselineValue ?? 0, 1);
  const maxVal = dataMax * 1.20;
  const stepX = width / (count - 1);
  const NUDGE_PX = 3; // nudge actual line up when it's at or above baseline

  const pts = data.map((v, i) => {
    let y = PAD_V + (1 - v / maxVal) * INNER_H;
    // If baseline exists and this point is at or above it, nudge upward
    if (baselineValue != null && baselineValue > 0) {
      const bY = PAD_V + (1 - baselineValue / maxVal) * INNER_H;
      if (y <= bY + NUDGE_PX) y = bY - NUDGE_PX;
    }
    return { x: i * stepX, y };
  });

  // Build smooth path using cubic bezier curves
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cpx = (prev.x + curr.x) / 2;
    d += ` C ${cpx} ${prev.y}, ${cpx} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  // Fill path (close to bottom)
  const fill = d + ` L ${pts[pts.length - 1].x} ${CHART_H} L ${pts[0].x} ${CHART_H} Z`;

  // Find peak point
  const peakIdx = data.indexOf(Math.max(...data));
  const peak = pts[peakIdx];

  // Baseline Y position
  const baselineY = baselineValue != null
    ? PAD_V + (1 - baselineValue / maxVal) * INNER_H
    : null;

  return (
    <View testID="trend-line-chart">
      <Svg width={width} height={CHART_H}>
        <Defs>
          <SvgGradient id="fillGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity={0.25} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </SvgGradient>
        </Defs>
        {/* Bottom axis */}
        <Line x1={0} y1={CHART_H - 1} x2={width} y2={CHART_H - 1} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
        {/* Fill area */}
        <Path d={fill} fill="url(#fillGrad)" />
        {/* Trend line */}
        <Path d={d} stroke={accent} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {/* Peak dot */}
        {data[peakIdx] > 0 && (
          <Circle cx={peak.x} cy={peak.y} r={3.5} fill={accent} />
        )}
        {/* Planned amount baseline — dashed golden line */}
        {baselineY != null && baselineValue != null && baselineValue > 0 && (
          <Line
            x1={0} y1={baselineY}
            x2={width} y2={baselineY}
            stroke="rgba(212,168,67,0.55)"
            strokeWidth={1.5}
            strokeDasharray="5,4"
          />
        )}
      </Svg>
    </View>
  );
}
