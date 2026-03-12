import React from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Line, Text as SvgText } from 'react-native-svg';

interface Props {
  data: (number | null)[];
  accent?: string;
  width: number;
  height?: number;
  baselineValue?: number;
  // Dual-channel props
  data2?: (number | null)[];
  target1?: number;
  target2?: number;
}

const PAD = { top: 12, bottom: 24, left: 28, right: 8 };
const CH2_COLOR = '#0891b2'; // Teal
const CH1_COLOR = '#D4A843'; // Gold/Amber

// Build polyline points from a data array, breaking on nulls (gaps)
function buildSegments(
  data: (number | null)[],
  min: number,
  max: number,
  w: number,
  h: number,
): string[][] {
  const range = max - min || 1;
  const segments: string[][] = [];
  let current: string[] = [];
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v == null) {
      if (current.length > 1) segments.push(current);
      current = [];
    } else {
      const x = PAD.left + (i / Math.max(data.length - 1, 1)) * (w - PAD.left - PAD.right);
      const y = PAD.top + (1 - (v - min) / range) * (h - PAD.top - PAD.bottom);
      current.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

function yPos(value: number, min: number, max: number, h: number): number {
  const range = max - min || 1;
  return PAD.top + (1 - (value - min) / range) * (h - PAD.top - PAD.bottom);
}

export default function TrendLineChart({
  data, accent = CH1_COLOR, width, height = 80,
  baselineValue, data2, target1, target2,
}: Props) {
  const H = height;
  const W = width;
  const isDual = data2 && data2.length > 0;

  // Collect all non-null values to determine shared scale
  const allValues: number[] = [];
  data.forEach(v => v != null && allValues.push(v));
  data2?.forEach(v => v != null && allValues.push(v));
  if (baselineValue != null) allValues.push(baselineValue);
  if (target1 != null) allValues.push(target1);
  if (target2 != null) allValues.push(target2);

  if (allValues.length === 0) return <View style={{ width: W, height: H }} />;

  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const padding = (rawMax - rawMin) * 0.1 || 1;
  const min = rawMin - padding;
  const max = rawMax + padding;

  // Build segments for ch1 (main data)
  const ch1Color = accent || CH1_COLOR;
  const ch1Segments = buildSegments(data, min, max, W, H);

  // Build segments for ch2 (optional second channel)
  const ch2Segments = isDual ? buildSegments(data2!, min, max, W, H) : [];

  // Y positions for target/baseline lines
  const bl1Y = baselineValue != null ? yPos(baselineValue, min, max, H) : null;
  const t1Y = target1 != null ? yPos(target1, min, max, H) : null;
  const t2Y = target2 != null ? yPos(target2, min, max, H) : null;

  // Y-axis labels
  const yLabels = [rawMax, rawMin].map((v, i) => ({
    y: i === 0 ? PAD.top + 4 : H - PAD.bottom - 2,
    label: v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0),
  }));

  return (
    <View testID="trend-line-chart" style={{ width: W, height: H }}>
      <Svg width={W} height={H}>
        {/* Y-axis labels */}
        {yLabels.map((yl, i) => (
          <SvgText key={i} x={2} y={yl.y} fontSize={8} fill="#888" textAnchor="start">{yl.label}</SvgText>
        ))}

        {/* Baseline / target1 dotted line (ch1) */}
        {bl1Y != null && (
          <Line x1={PAD.left} y1={bl1Y} x2={W - PAD.right} y2={bl1Y}
            stroke={`${ch1Color}99`} strokeWidth={1} strokeDasharray="4,3" />
        )}
        {t1Y != null && t1Y !== bl1Y && (
          <Line x1={PAD.left} y1={t1Y} x2={W - PAD.right} y2={t1Y}
            stroke={`${ch1Color}99`} strokeWidth={1} strokeDasharray="4,3" />
        )}

        {/* Target2 dotted line (ch2) */}
        {t2Y != null && (
          <Line x1={PAD.left} y1={t2Y} x2={W - PAD.right} y2={t2Y}
            stroke={`${CH2_COLOR}99`} strokeWidth={1} strokeDasharray="4,3" />
        )}

        {/* CH2 solid line segments */}
        {ch2Segments.map((pts, i) => (
          <Polyline key={`ch2-${i}`} points={pts.join(' ')} fill="none"
            stroke={CH2_COLOR} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        ))}

        {/* CH1 solid line segments */}
        {ch1Segments.map((pts, i) => (
          <Polyline key={`ch1-${i}`} points={pts.join(' ')} fill="none"
            stroke={ch1Color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </Svg>
    </View>
  );
}
