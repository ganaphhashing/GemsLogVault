import React from 'react';
import { View } from 'react-native';
import Svg, {
  Path, Defs, LinearGradient as SvgGradient, Stop, Line, Circle, Text as SvgText
} from 'react-native-svg';

interface Props {
  data: (number | null)[];   // 90 nullable values (null = no log that day)
  accent: string;
  width: number;
  baselineValue?: number;
}

const CHART_H   = 72;
const PAD_V     = 8;
const INNER_H   = CHART_H - PAD_V * 2;
const GOLD      = '#D4A843';
const GOLD_DASH = 'rgba(212,168,67,0.55)';
const NUDGE_PX  = 3;

export default function TrendLineChart({ data, accent, width, baselineValue }: Props) {
  const count = data.length;
  if (count < 1) return null;

  const baseline = baselineValue && baselineValue > 0 ? baselineValue : null;
  const nonNull  = data.filter(v => v != null) as number[];
  const dataMax  = nonNull.length > 0 ? Math.max(...nonNull) : (baseline ?? 1);
  const maxVal   = baseline ? Math.max(baseline * 2.0, dataMax * 1.05) : dataMax * 1.20 || 1;
  const stepX    = count > 1 ? width / (count - 1) : width / 2;

  const toY = (v: number) => {
    const clamped = baseline ? Math.min(v, baseline * 2) : v;
    return PAD_V + (1 - clamped / maxVal) * INNER_H;
  };

  const baselineY = baseline != null ? toY(baseline) : null;

  type Pt = { x: number; y: number };
  const segments: Pt[][] = [];
  const outliers: { x: number; y: number }[] = [];
  let current: Pt[] = [];

  data.forEach((v, i) => {
    const x = count > 1 ? i * stepX : width / 2;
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

  const buildPath = (seg: Pt[]) => {
    if (seg.length === 0) return '';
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

  const buildFill = (seg: Pt[]) => {
    if (seg.length < 2) return '';
    return buildPath(seg) + ` L ${seg[seg.length - 1].x} ${CHART_H} L ${seg[0].x} ${CHART_H} Z`;
  };

  // Peak point across all segments
  const allPts = segments.flat();
  const peakPt = allPts.length > 0 ? allPts.reduce((a, b) => a.y < b.y ? a : b) : null;

  return (
    <View testID="trend-line-chart">
      <Svg width={width} height={CHART_H}>
        <Defs>
          <SvgGradient id="fillGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={GOLD} stopOpacity={0.20} />
            <Stop offset="1" stopColor={GOLD} stopOpacity={0} />
          </SvgGradient>
        </Defs>
        {/* Bottom axis */}
        <Line x1={0} y1={CHART_H - 1} x2={width} y2={CHART_H - 1} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
        {/* Fill areas */}
        {segments.map((seg, si) => (
          <Path key={`fill-${si}`} d={buildFill(seg)} fill="url(#fillGrad)" />
        ))}
        {/* Trend lines / dots */}
        {segments.map((seg, si) =>
          seg.length === 1 ? (
            <Circle key={`dot-${si}`} cx={seg[0].x} cy={seg[0].y} r={3} fill={GOLD} />
          ) : (
            <Path key={`line-${si}`} d={buildPath(seg)} stroke={GOLD} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          )
        )}
        {/* Peak dot for multi-point segments */}
        {peakPt && segments.some(s => s.length > 1) && (
          <Circle cx={peakPt.x} cy={peakPt.y} r={3.5} fill={GOLD} />
        )}
        {/* Baseline — dashed golden */}
        {baselineY != null && baseline != null && (
          <Line x1={0} y1={baselineY} x2={width} y2={baselineY} stroke={GOLD_DASH} strokeWidth={1.5} strokeDasharray="5,4" />
        )}
        {/* Outlier "+" symbols */}
        {outliers.map((o, oi) => (
          <SvgText key={oi} x={o.x} y={Math.max(o.y - 2, PAD_V + 8)} fontSize={10} fontWeight="700" fill={GOLD} textAnchor="middle">+</SvgText>
        ))}
      </Svg>
    </View>
  );
}
