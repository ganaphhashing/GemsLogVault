import React from 'react';
import { View } from 'react-native';
import Svg, { Path, Circle, Line, Text as SvgText } from 'react-native-svg';

interface Props {
  data: (number | null)[];
  accent: string;
  width: number;
  height?: number;
  baselineValue?: number;
  /** Optional second channel data — renders a teal sparkline beneath the first */
  data2?: (number | null)[];
}

const GOLD_SOLID  = '#D4A843';
const GOLD_DASHED = 'rgba(212,168,67,0.50)';
const TEAL_SOLID  = '#0891b2';
const DEFAULT_H   = 28;
const PAD_V       = 3;
const NUDGE_PX    = 2;

type Pt = { x: number; y: number };

function buildSpline(pts: (number | null)[], width: number, height: number, yMax: number, baseline: number | null) {
  const usableH = height - PAD_V * 2;
  const stepX   = pts.length > 1 ? width / (pts.length - 1) : width / 2;
  const baselineY = baseline != null ? (height - PAD_V) - (Math.min(baseline, yMax) / yMax) * usableH : null;
  const toY = (v: number) => (height - PAD_V) - (Math.min(v, yMax) / yMax) * usableH;

  const segments: Pt[][] = [];
  const outliers: Pt[] = [];
  let current: Pt[] = [];

  pts.forEach((v, i) => {
    const x = pts.length > 1 ? i * stepX : width / 2;
    if (v == null) {
      if (current.length > 0) { segments.push(current); current = []; }
      return;
    }
    const capped = baseline != null && v > baseline * 2;
    let y = toY(v);
    if (baselineY != null && y >= baselineY - NUDGE_PX) y = baselineY - NUDGE_PX;
    current.push({ x, y });
    if (capped) outliers.push({ x, y });
  });
  if (current.length > 0) segments.push(current);
  return { segments, outliers, baselineY };
}

function buildPath(seg: Pt[]) {
  if (seg.length === 0) return '';
  if (seg.length === 1) return `M ${seg[0].x} ${seg[0].y}`;
  let d = `M ${seg[0].x} ${seg[0].y}`;
  for (let i = 1; i < seg.length; i++) {
    const p = seg[i - 1]; const c = seg[i];
    const cpx = (p.x + c.x) / 2;
    d += ` C ${cpx} ${p.y}, ${cpx} ${c.y}, ${c.x} ${c.y}`;
  }
  return d;
}

export default function MiniTrendLine({ data, accent, width, height = DEFAULT_H, baselineValue, data2 }: Props) {
  const pts1 = data.slice(-90);
  const pts2 = data2 ? data2.slice(-90) : [];
  const isDual = pts2.length > 0;

  const baseline = baselineValue && baselineValue > 0 ? baselineValue : null;
  const nonNull1 = pts1.filter(v => v != null) as number[];
  const nonNull2 = pts2.filter(v => v != null) as number[];
  const allNonNull = [...nonNull1, ...nonNull2];

  const dataMax = allNonNull.length > 0 ? Math.max(...allNonNull) : 0;
  const yMax = (baseline != null && baseline > 0) ? baseline : (dataMax > 0 ? dataMax * 1.25 : 1);

  const { segments: segs1, outliers: out1, baselineY } = buildSpline(pts1, width, height, yMax, baseline);
  const { segments: segs2 } = isDual ? buildSpline(pts2, width, height, yMax, null) : { segments: [] };

  if (allNonNull.length === 0 && baseline == null) return <View style={{ width, height }} />;

  return (
    <View testID="mini-trend-line" style={{ width, height }}>
      <Svg width={width} height={height}>
        {/* Baseline dashed line */}
        {baselineY != null && baseline != null && (
          <Line x1={0} y1={baselineY} x2={width} y2={baselineY}
            stroke={GOLD_DASHED} strokeWidth={1.5} strokeDasharray="5,4" />
        )}

        {/* CH2 — teal sparkline (drawn first, under ch1) */}
        {segs2.map((seg, si) =>
          seg.length === 1 ? (
            <Circle key={`d2-${si}`} cx={seg[0].x} cy={seg[0].y} r={2} fill={TEAL_SOLID} />
          ) : (
            <Path key={`l2-${si}`} d={buildPath(seg)} stroke={TEAL_SOLID}
              strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          )
        )}

        {/* CH1 — gold sparkline */}
        {segs1.map((seg, si) =>
          seg.length === 1 ? (
            <Circle key={`d1-${si}`} cx={seg[0].x} cy={seg[0].y} r={2.5} fill={GOLD_SOLID} />
          ) : (
            <Path key={`l1-${si}`} d={buildPath(seg)} stroke={GOLD_SOLID}
              strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          )
        )}
        {segs1.filter(s => s.length > 1).map((seg, si) => (
          <Circle key={`ep1-${si}`} cx={seg[seg.length-1].x} cy={seg[seg.length-1].y} r={2} fill={GOLD_SOLID} />
        ))}
        {out1.map((o, oi) => (
          <SvgText key={oi} x={o.x} y={Math.max(o.y - 1, PAD_V + 6)}
            fontSize={8} fontWeight="700" fill={GOLD_SOLID} textAnchor="middle">+</SvgText>
        ))}
      </Svg>
    </View>
  );
}
