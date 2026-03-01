import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, {
  Path, Defs, LinearGradient as SvgGradient, Stop, Line, Circle
} from 'react-native-svg';

interface Props {
  data: number[];   // 30 values
  accent: string;
  width: number;
}

const CHART_H = 72;
const PAD_V = 8;
const INNER_H = CHART_H - PAD_V * 2;

export default function TrendLineChart({ data, accent, width }: Props) {
  const count = data.length;
  if (count < 2) return null;

  const maxVal = Math.max(...data, 1);
  const stepX = width / (count - 1);

  const pts = data.map((v, i) => ({
    x: i * stepX,
    y: PAD_V + (1 - v / maxVal) * INNER_H,
  }));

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

  return (
    <View testID="trend-line-chart">
      <Svg width={width} height={CHART_H}>
        <Defs>
          <SvgGradient id="fillGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity={0.25} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </SvgGradient>
        </Defs>
        {/* Baseline */}
        <Line x1={0} y1={CHART_H - 1} x2={width} y2={CHART_H - 1} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
        {/* Fill area */}
        <Path d={fill} fill="url(#fillGrad)" />
        {/* Line */}
        <Path d={d} stroke={accent} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {/* Peak dot */}
        {data[peakIdx] > 0 && (
          <Circle cx={peak.x} cy={peak.y} r={3.5} fill={accent} />
        )}
      </Svg>
    </View>
  );
}
