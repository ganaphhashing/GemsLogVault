import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Rect, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';

interface DataPoint { date: string; amount: number; label: string; }

interface Props {
  data: DataPoint[];
  accent: string;
  width: number;
}

const CHART_H = 60;
const LABEL_H = 18;
const TOTAL_H = CHART_H + LABEL_H;

export default function SparklineChart({ data, accent, width }: Props) {
  const count = data.length;
  if (count === 0) return null;

  const gap = 4;
  const barW = Math.max(4, (width - gap * (count - 1)) / count);
  const maxVal = Math.max(...data.map(d => d.amount), 1);

  return (
    <View testID="sparkline-chart">
      <Svg width={width} height={TOTAL_H}>
        <Defs>
          <SvgGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity={1} />
            <Stop offset="1" stopColor={accent} stopOpacity={0.4} />
          </SvgGradient>
        </Defs>
        {data.map((d, i) => {
          const x = i * (barW + gap);
          const barH = Math.max(2, (d.amount / maxVal) * CHART_H);
          const y = CHART_H - barH;
          return (
            <Rect
              key={d.date}
              x={x}
              y={y}
              width={barW}
              height={barH}
              fill={d.amount > 0 ? 'url(#barGrad)' : 'rgba(255,255,255,0.08)'}
              rx={3}
            />
          );
        })}
      </Svg>
      {/* Day Labels */}
      <View style={[styles.labels, { width }]}>
        {data.map(d => (
          <Text key={d.date} style={[styles.label, { width: barW + gap }]} numberOfLines={1}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', marginTop: 2 },
  label: { color: 'rgba(255,255,255,0.35)', fontSize: 9, textAlign: 'center' },
});
