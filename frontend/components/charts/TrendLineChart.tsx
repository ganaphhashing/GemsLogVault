import React from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Line, Text as SvgText, Circle } from 'react-native-svg';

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

const PAD = { top: 16, bottom: 28, left: 32, right: 10 };
const CH2_COLOR = '#0891b2';
const CH1_COLOR = '#D4A843';

// Cap a value at ±100% of target; return { capped, isOutlier }
function applyDeviationCap(
  v: number,
  target: number | undefined,
): { capped: number; isOutlier: boolean } {
  if (!target || target === 0) return { capped: v, isOutlier: false };
  const cap = target * 2; // +100% above target
  if (v > cap) return { capped: cap, isOutlier: true };
  return { capped: v, isOutlier: false };
}

// Build polyline point-strings and outlier x positions, breaking on nulls
function buildSegments(
  data: (number | null)[],
  target: number | undefined,
  min: number,
  max: number,
  w: number,
  h: number,
): { segments: string[][]; outlierXY: { x: number; y: number }[] } {
  const range = max - min || 1;
  const segments: string[][] = [];
  const outlierXY: { x: number; y: number }[] = [];
  let current: string[] = [];

  for (let i = 0; i < data.length; i++) {
    const raw = data[i];
    if (raw == null || raw === 0) {
      // null / 0 = not logged → physical line break
      if (current.length > 1) segments.push(current);
      current = [];
    } else {
      const { capped, isOutlier } = applyDeviationCap(raw, target);
      const x = PAD.left + (i / Math.max(data.length - 1, 1)) * (w - PAD.left - PAD.right);
      const y = PAD.top + (1 - (capped - min) / range) * (h - PAD.top - PAD.bottom);
      current.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      if (isOutlier) outlierXY.push({ x, y });
    }
  }
  if (current.length > 1) segments.push(current);
  return { segments, outlierXY };
}

function yPos(value: number, min: number, max: number, h: number): number {
  const range = max - min || 1;
  return PAD.top + (1 - (value - min) / range) * (h - PAD.top - PAD.bottom);
}

export default function TrendLineChart({
  data, accent = CH1_COLOR, width, height = 90,
  baselineValue, data2, target1, target2,
}: Props) {
  const H = height;
  const W = width;
  const isDual = data2 && data2.length > 0;

  // Collect capped values for shared scale — 0/null excluded
  const allCapped: number[] = [];
  data.forEach(v => {
    if (v == null || v === 0) return;
    allCapped.push(applyDeviationCap(v, target1).capped);
  });
  data2?.forEach(v => {
    if (v == null || v === 0) return;
    allCapped.push(applyDeviationCap(v, target2).capped);
  });
  if (baselineValue != null && baselineValue > 0) allCapped.push(baselineValue);

  // Dynamic Y-scale: anchor minimum to 0 so target line has real meaning;
  // top of scale = max(data_cap, target * 1.15) for breathing room
  const dataMax = allCapped.length > 0 ? Math.max(...allCapped) : 1;
  const effectiveTarget = target1 ?? target2 ?? 0;
  const yScaleMax = effectiveTarget > 0
    ? Math.max(dataMax, effectiveTarget * 1.15)
    : dataMax * 1.1 || 1;
  const min = 0;
  const max = yScaleMax;

  if (allCapped.length === 0 && !target1 && !target2 && !baselineValue) {
    return <View style={{ width: W, height: H }} />;
  }

  const ch1Color = accent || CH1_COLOR;
  const { segments: ch1Segs, outlierXY: ch1Outliers } = buildSegments(data, target1, min, max, W, H);
  const { segments: ch2Segs, outlierXY: ch2Outliers } = isDual
    ? buildSegments(data2!, target2, min, max, W, H)
    : { segments: [], outlierXY: [] };

  const bl1Y = baselineValue != null && baselineValue > 0 ? yPos(baselineValue, min, max, H) : null;
  const t1Y = target1 != null && target1 > 0 ? yPos(target1, min, max, H) : null;
  const t2Y = target2 != null && target2 > 0 ? yPos(target2, min, max, H) : null;

  // Y-axis: 3 labels — max, target (if set), 0
  const yAxisLabels: { y: number; label: string }[] = [];
  yAxisLabels.push({
    y: PAD.top + 4,
    label: yScaleMax >= 1000 ? `${(yScaleMax / 1000).toFixed(1)}k` : yScaleMax.toFixed(0),
  });
  if (effectiveTarget > 0 && effectiveTarget < yScaleMax * 0.85) {
    yAxisLabels.push({
      y: yPos(effectiveTarget, min, max, H),
      label: effectiveTarget >= 1000 ? `${(effectiveTarget / 1000).toFixed(1)}k` : String(effectiveTarget),
    });
  }
  yAxisLabels.push({ y: H - PAD.bottom + 2, label: '0' });

  // X-axis: regressive labels — show "90d", "45d", "Today"
  const n = data.length;
  const xLabels = [
    { i: 0, label: `${n}d` },
    { i: Math.floor((n - 1) / 2), label: `${n - 1 - Math.floor((n - 1) / 2)}d` },
    { i: n - 1, label: 'Today' },
  ];

  return (
    <View testID="trend-line-chart" style={{ width: W, height: H }}>
      <Svg width={W} height={H}>
        {/* Y-axis labels */}
        {yAxisLabels.map((yl, i) => (
          <SvgText key={`yl-${i}`} x={2} y={yl.y} fontSize={8} fill="#888" textAnchor="start">
            {yl.label}
          </SvgText>
        ))}

        {/* X-axis regressive labels */}
        {xLabels.map(({ i, label }) => {
          const xp = PAD.left + (i / Math.max(n - 1, 1)) * (W - PAD.left - PAD.right);
          return (
            <SvgText key={`xl-${i}`} x={xp} y={H - 2} fontSize={7} fill="#888"
              textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
              {label}
            </SvgText>
          );
        })}

        {/* Baseline dotted line (financial target / gemAmount) */}
        {bl1Y != null && (
          <Line x1={PAD.left} y1={bl1Y} x2={W - PAD.right} y2={bl1Y}
            stroke={`${ch1Color}88`} strokeWidth={1} strokeDasharray="4,3" />
        )}

        {/* Ch1 target dotted line */}
        {t1Y != null && t1Y !== bl1Y && (
          <Line x1={PAD.left} y1={t1Y} x2={W - PAD.right} y2={t1Y}
            stroke={`${ch1Color}88`} strokeWidth={1} strokeDasharray="4,3" />
        )}

        {/* Ch2 target dotted line */}
        {t2Y != null && (
          <Line x1={PAD.left} y1={t2Y} x2={W - PAD.right} y2={t2Y}
            stroke={`${CH2_COLOR}88`} strokeWidth={1} strokeDasharray="4,3" />
        )}

        {/* CH2 solid segments */}
        {ch2Segs.map((pts, i) => (
          <Polyline key={`ch2-${i}`} points={pts.join(' ')} fill="none"
            stroke={CH2_COLOR} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        ))}

        {/* CH1 solid segments */}
        {ch1Segs.map((pts, i) => (
          <Polyline key={`ch1-${i}`} points={pts.join(' ')} fill="none"
            stroke={ch1Color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        ))}

        {/* "++" outlier indicators for ch1 */}
        {ch1Outliers.map(({ x, y }, i) => (
          <React.Fragment key={`oc1-${i}`}>
            <Circle cx={x} cy={y} r={3} fill={ch1Color} />
            <SvgText x={x + 4} y={y - 3} fontSize={7} fill={ch1Color} fontWeight="bold">++</SvgText>
          </React.Fragment>
        ))}

        {/* "++" outlier indicators for ch2 */}
        {ch2Outliers.map(({ x, y }, i) => (
          <React.Fragment key={`oc2-${i}`}>
            <Circle cx={x} cy={y} r={3} fill={CH2_COLOR} />
            <SvgText x={x + 4} y={y - 3} fontSize={7} fill={CH2_COLOR} fontWeight="bold">++</SvgText>
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
}
