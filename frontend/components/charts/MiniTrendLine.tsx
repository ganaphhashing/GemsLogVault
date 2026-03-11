import React from 'react';
import { View } from 'react-native';
import Svg, { Path, Circle, Line, Text as SvgText } from 'react-native-svg';

interface Props {
  /** Daily totals, oldest→newest. null/undefined entries = no-log gap days */
  data: (number | null)[];
  accent: string;
  width: number;
  height?: number;
  /** Planned amount — drawn as dashed horizontal baseline */
  baselineValue?: number;
}

const GOLD_SOLID  = '#D4A843';
const GOLD_DASHED = 'rgba(212,168,67,0.55)';
const DEFAULT_H   = 28;
const PAD_V       = 3;

export default function MiniTrendLine({ data, accent, width, height = DEFAULT_H, baselineValue }: Props) {
  const pts = data.slice(-90);
  if (pts.length < 2) return <View style={{ width, height }} />;

  // Y-axis: 0% → 200% of baseline (if available), otherwise fit to data
  // Outlier capping at 200% of baseline
  const baseline = baselineValue && baselineValue > 0 ? baselineValue : null;
  const yMax = baseline ? baseline * 2.0 : Math.max(...pts.filter(v => v != null) as number[], 1) * 1.20;
  const yMin = 0;
  const range = yMax - yMin || 1;
  const usableH = height - PAD_V * 2;
  const stepX = width / (pts.length - 1);

  // Baseline Y position
  const baselineY = baseline != null ? (height - PAD_V) - ((baseline - yMin) / range) * usableH : null;
  // 100% of baseline sits at a well-defined Y; actual line is nudged 2px above it when equal
  const NUDGE_PX = 2;

  // Build SVG path with gaps for null days
  // We collect segments: each run of consecutive non-null values becomes one Path
  type Seg = { x: number; y: number }[];
  const segments: Seg[] = [];
  const outliers: { x: number; y: number; capped: boolean }[] = [];
  let current: Seg = [];

  pts.forEach((v, i) => {
    const x = i * stepX;
    if (v == null) {
      // Gap day — push current segment if it has content and reset
      if (current.length > 0) { segments.push(current); current = []; }
      return;
    }
    // Clamp outliers at yMax
    const capped = v > yMax;
    const clamped = Math.min(v, yMax);
    let y = (height - PAD_V) - ((clamped - yMin) / range) * usableH;
    // Nudge actual line above baseline when equal
    if (baselineY != null && y >= baselineY - NUDGE_PX) {
      y = baselineY - NUDGE_PX;
    }
    current.push({ x, y });
    if (capped) outliers.push({ x, y, capped: true });
  });
  if (current.length > 0) segments.push(current);

  // Build smooth bezier path for each segment
  const buildPath = (seg: Seg) => {
    if (seg.length === 1) return `M ${seg[0].x} ${seg[0].y}`;
    let d = `M ${seg[0].x} ${seg[0].y}`;
    for (let i = 1; i < seg.length; i++) {
      const p = seg[i - 1];
      const c = seg[i];
      const cpx = (p.x + c.x) / 2;
      d += ` C ${cpx} ${p.y}, ${cpx} ${c.y}, ${c.x} ${c.y}`;
    }
    return d;
  };

  return (
    <View testID="mini-trend-line" style={{ width, height }}>
      <Svg width={width} height={height}>
        {/* Baseline — dashed horizontal */}
        {baselineY != null && baseline != null && (
          <Line
            x1={0} y1={baselineY}
            x2={width} y2={baselineY}
            stroke={GOLD_DASHED}
            strokeWidth={1}
            strokeDasharray="4,3"
          />
        )}
        {/* Actual trendline segments — solid golden (with gaps for null days) */}
        {segments.map((seg, si) => (
          <Path
            key={si}
            d={buildPath(seg)}
            stroke={GOLD_SOLID}
            strokeWidth={1.5}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {/* Outlier "+" indicators */}
        {outliers.map((o, oi) => (
          <SvgText
            key={oi}
            x={o.x}
            y={Math.max(o.y - 1, PAD_V + 6)}
            fontSize={8}
            fontWeight="700"
            fill={GOLD_SOLID}
            textAnchor="middle"
          >+</SvgText>
        ))}
      </Svg>
    </View>
  );
}
