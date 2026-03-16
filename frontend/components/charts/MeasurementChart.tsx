/**
 * MeasurementChart — Range-aware SVG line chart
 * - Broken lines: null / zero = gap (no interpolation)
 * - ±100% deviation cap: values > 2×target are visually capped, "+" marked
 * - Y-axis auto-scales: 0 → 2×target (or auto from data if no target)
 * - Two-series support (ch1 accent + ch2 accent2)
 */
import React from 'react';
import Svg, { Polyline, Line, Circle, Text as SvgText } from 'react-native-svg';

const CHART_H = 80;   // plotable SVG height
const PAD_L = 28;     // left padding for Y-axis labels
const PAD_R = 6;
const PAD_T = 10;     // headroom above the line
const PAD_B = 4;      // bottom padding
const PLOT_H = CHART_H - PAD_T - PAD_B;

interface Props {
  data: (number | null)[];
  data2?: (number | null)[];
  accent?: string;
  accent2?: string;
  width: number;
  baselineValue?: number;   // primary target / ch1 target
  baselineValue2?: number;  // ch2 target
}

export default function MeasurementChart({
  data, data2,
  accent = '#D4A843', accent2 = '#0891b2',
  width,
  baselineValue = 0, baselineValue2 = 0,
}: Props) {
  const plotW = Math.max(width - PAD_L - PAD_R, 10);
  const count = data.length;

  // ── Y-axis bounds ──────────────────────────────────────────────────────────
  const maxTarget = Math.max(baselineValue, baselineValue2);
  const allVals = [...data, ...(data2 ?? [])].filter((v): v is number => v != null && v > 0);
  const rawMax = allVals.length > 0 ? Math.max(...allVals) : maxTarget > 0 ? maxTarget : 1;
  const yMax = maxTarget > 0 ? maxTarget * 2 : Math.max(rawMax * 1.2, 1);

  // ── Coordinate helpers ────────────────────────────────────────────────────
  const xOf = (i: number): number =>
    PAD_L + (count <= 1 ? plotW / 2 : (i / (count - 1)) * plotW);
  const yOf = (v: number): number => {
    const capped = Math.min(v, yMax);
    return PAD_T + PLOT_H - (capped / yMax) * PLOT_H;
  };

  // ── Build contiguous segments ──────────────────────────────────────────────
  type Pt = { i: number; v: number };
  const buildSegments = (arr: (number | null)[]): Pt[][] => {
    const segs: Pt[][] = [];
    let cur: Pt[] = [];
    arr.forEach((v, i) => {
      if (v != null && v > 0) {
        cur.push({ i, v });
      } else {
        if (cur.length) { segs.push(cur); cur = []; }
      }
    });
    if (cur.length) segs.push(cur);
    return segs;
  };

  const renderSeries = (arr: (number | null)[], color: string) =>
    buildSegments(arr).map((seg, si) => {
      if (seg.length === 1) {
        return (
          <Circle
            key={si}
            cx={xOf(seg[0].i)} cy={yOf(seg[0].v)}
            r={2.5} fill={color}
          />
        );
      }
      const pts = seg.map(({ i, v }) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
      return (
        <Polyline
          key={si}
          points={pts}
          fill="none" stroke={color}
          strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
        />
      );
    });

  // ── Cap "++" indicators ──────────────────────────────────────────────────
  const renderCapBadges = (arr: (number | null)[], color: string) => {
    if (maxTarget <= 0) return null;
    return arr.map((v, i) =>
      v != null && v > yMax ? (
        <SvgText
          key={i} x={xOf(i)} y={yOf(yMax) - 2}
          fontSize={7} fill={color} textAnchor="middle" fontWeight="bold"
        >
          +
        </SvgText>
      ) : null,
    );
  };

  // ── Y-axis tick labels ────────────────────────────────────────────────────
  const ticks = maxTarget > 0
    ? [0, maxTarget, yMax]
    : [0, parseFloat((yMax / 2).toFixed(1)), yMax];

  const fmtTick = (v: number) => {
    if (v >= 1000) return `${(v / 1000).toFixed(0)}k`;
    return v % 1 === 0 ? String(v) : v.toFixed(1);
  };

  // ── Baseline dashed lines ─────────────────────────────────────────────────
  const baseY1 = baselineValue > 0 ? yOf(baselineValue) : null;
  const baseY2 = baselineValue2 > 0 ? yOf(baselineValue2) : null;

  return (
    <Svg width={width} height={CHART_H}>
      {/* Y-axis tick labels */}
      {ticks.map((tick, ti) => (
        <SvgText
          key={ti}
          x={PAD_L - 3} y={yOf(tick) + 3.5}
          fontSize={8} fill="rgba(255,255,255,0.35)" textAnchor="end"
        >
          {fmtTick(tick)}
        </SvgText>
      ))}

      {/* Baseline dashed lines */}
      {baseY1 != null && (
        <Line
          x1={PAD_L} y1={baseY1} x2={PAD_L + plotW} y2={baseY1}
          stroke={`${accent}88`} strokeWidth={1} strokeDasharray="4,3"
        />
      )}
      {baseY2 != null && (
        <Line
          x1={PAD_L} y1={baseY2} x2={PAD_L + plotW} y2={baseY2}
          stroke={`${accent2}88`} strokeWidth={1} strokeDasharray="4,3"
        />
      )}

      {/* Data series */}
      {renderSeries(data, accent)}
      {data2 && data2.length > 0 && renderSeries(data2, accent2)}

      {/* Cap badges */}
      {renderCapBadges(data, accent)}
      {data2 && renderCapBadges(data2, accent2)}
    </Svg>
  );
}
