import React, { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SText } from 'react-native-svg';
import { getTable, lookupLms, percentileToZScore, weightForAge, heightForAge, headCircumferenceForAge, zScoreToValue } from 'who-growth-standards';
import { useKobbi } from './store';
import { Btn, Card, Chip, Field, Row, T, useTheme } from './ui';
import { ageDays } from './reminders';
import { Ev } from './types';

export type Metric = 'wfa' | 'lhfa' | 'hcfa';
export const METRICS: { k: Metric; label: string; unit: string; field: 'weight' | 'length' | 'head' }[] = [
  { k: 'wfa', label: 'Weight', unit: 'kg', field: 'weight' },
  { k: 'lhfa', label: 'Length', unit: 'cm', field: 'length' },
  { k: 'hcfa', label: 'Head', unit: 'cm', field: 'head' },
];
const PCTS = [3, 15, 50, 85, 97];

export function percentileOf(metric: Metric, value: number, sex: 'male' | 'female', days: number) {
  const fn = metric === 'wfa' ? weightForAge : metric === 'lhfa' ? heightForAge : headCircumferenceForAge;
  try {
    return fn(value, { sex, ageDays: days }).percentile;
  } catch {
    return null;
  }
}

const ord = (p: number) => {
  const r = Math.round(p);
  return r + (r % 10 === 1 && r !== 11 ? 'st' : r % 10 === 2 && r !== 12 ? 'nd' : r % 10 === 3 && r !== 13 ? 'rd' : 'th');
};
export const fmtPct = (p: number | null) => (p === null ? '—' : p < 1 ? '<1st' : p > 99 ? '>99th' : ord(p));

export function growthPoints(evs: Ev[], birth: string, field: string) {
  return evs
    .filter((e) => e.type === 'growth' && e.data?.[field])
    .map((e) => ({ days: ageDays(birth, new Date(e.started_at).getTime()), v: Number(e.data[field]) }))
    .sort((a, b) => a.days - b.days);
}

export function GrowthChart({ metric, sex, birth, evs, width }: { metric: Metric; sex: 'male' | 'female'; birth: string; evs: Ev[]; width: number }) {
  const t = useTheme();
  const m = METRICS.find((x) => x.k === metric)!;
  const pts = growthPoints(evs, birth, m.field);
  const table = getTable(metric, sex);
  const xMax = Math.max(120, ...pts.map((p) => p.days + 30), ageDays(birth) + 30);
  const H = 220, P = 30;
  const curve = (pct: number) => {
    const z = percentileToZScore(pct);
    const out: [number, number][] = [];
    for (let d = 0; d <= xMax; d += Math.max(1, Math.round(xMax / 60))) {
      const r = lookupLms(table, d, { clamp: true });
      out.push([d, zScoreToValue(z, r.l, r.m, r.s)]);
    }
    return out;
  };
  const curves = PCTS.map((p) => ({ p, c: curve(p) }));
  const yMin = Math.min(curves[0].c[0][1], ...pts.map((p) => p.v)) * 0.95;
  const yMax = Math.max(curves[4].c[curves[4].c.length - 1][1], ...pts.map((p) => p.v)) * 1.03;
  const X = (d: number) => P + (d / xMax) * (width - P - 10);
  const Y = (v: number) => H - P - ((v - yMin) / (yMax - yMin)) * (H - P - 10);
  return (
    <Svg width={width} height={H}>
      <Line x1={P} y1={H - P} x2={width - 10} y2={H - P} stroke={t.border} />
      <Line x1={P} y1={10} x2={P} y2={H - P} stroke={t.border} />
      {curves.map(({ p, c }) => (
        <G key={p}>
          <Path d={c.map(([d, v], i) => `${i ? 'L' : 'M'}${X(d)},${Y(v)}`).join(' ')} stroke={p === 50 ? t.accent : t.sub} strokeWidth={p === 50 ? 2 : 1} strokeDasharray={p === 50 ? undefined : '4 4'} fill="none" />
          <SText x={X(c[c.length - 1][0]) - 2} y={Y(c[c.length - 1][1]) - 3} fontSize={9} fill={t.sub} textAnchor="end">{p}</SText>
        </G>
      ))}
      {pts.length > 1 && <Path d={pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.days)},${Y(p.v)}`).join(' ')} stroke={t.text} strokeWidth={2} fill="none" />}
      {pts.map((p, i) => <Circle key={i} cx={X(p.days)} cy={Y(p.v)} r={4} fill={t.text} />)}
      <SText x={P} y={H - 10} fontSize={10} fill={t.sub}>birth</SText>
      <SText x={width - 10} y={H - 10} fontSize={10} fill={t.sub} textAnchor="end">{Math.round(xMax / 30.4)} mo</SText>
      <SText x={4} y={14} fontSize={10} fill={t.sub}>{m.unit}</SText>
    </Svg>
  );
}

export function GrowthCard() {
  const { family, events, addEvent, canLog, updateFamily } = useKobbi();
  const { width } = useWindowDimensions();
  const [metric, setMetric] = useState<Metric>('wfa');
  const [adding, setAdding] = useState(false);
  const [w, setW] = useState('');
  const [l, setL] = useState('');
  const [h, setH] = useState('');
  const [when, setWhen] = useState(new Date().toISOString().slice(0, 16).replace('T', ' '));
  if (!family) return null;
  const sex = family.baby_sex;
  const latest = events.find((e) => e.type === 'growth');
  const days = latest ? ageDays(family.baby_birth, new Date(latest.started_at).getTime()) : 0;
  return (
    <Card>
      <T sub size={12} bold>GROWTH & PERCENTILES (WHO)</T>
      {!sex ? (
        <>
          <T sub>WHO charts differ for boys and girls. Which chart should we use?</T>
          <Row><Chip label="Boy chart" onPress={() => updateFamily({ baby_sex: 'male' })} /><Chip label="Girl chart" onPress={() => updateFamily({ baby_sex: 'female' })} /></Row>
        </>
      ) : (
        <>
          {latest ? (
            <Row style={{ justifyContent: 'space-around' }}>
              {METRICS.map((m) => {
                const v = latest.data?.[m.field];
                return (
                  <View key={m.k} style={{ alignItems: 'center' }}>
                    <T sub size={12}>{m.label}</T>
                    <T bold>{v ? `${v} ${m.unit}` : '—'}</T>
                    <T sub size={12}>{v ? fmtPct(percentileOf(m.k, Number(v), sex, days)) : ''}</T>
                  </View>
                );
              })}
            </Row>
          ) : <T sub>No measurements yet.</T>}
          <Row style={{ justifyContent: 'center' }}>
            {METRICS.map((m) => <Chip key={m.k} label={m.label} on={metric === m.k} onPress={() => setMetric(m.k)} />)}
          </Row>
          <GrowthChart metric={metric} sex={sex} birth={family.baby_birth} evs={events} width={Math.min(width, 560) - 70} />
          <T sub size={11}>Lines show the 3rd–97th WHO percentiles. Percentiles describe, they don't diagnose — your doctor looks at the trend.</T>
        </>
      )}
      {canLog && (adding ? (
        <View style={{ gap: 8 }}>
          <Field placeholder="Weight (kg) e.g. 4.25" keyboardType="decimal-pad" value={w} onChangeText={setW} />
          <Field placeholder="Length (cm) e.g. 54.5" keyboardType="decimal-pad" value={l} onChangeText={setL} />
          <Field placeholder="Head circumference (cm) e.g. 37.2" keyboardType="decimal-pad" value={h} onChangeText={setH} />
          <Field placeholder="Date & time YYYY-MM-DD HH:MM" value={when} onChangeText={setWhen} />
          <Row>
            <Btn label="Save" style={{ flex: 1 }} disabled={!(w || l || h)} onPress={async () => {
              const d = new Date(when.replace(' ', 'T'));
              const n = (x: string) => (x ? Number(x.replace(',', '.')) : undefined);
              await addEvent({ type: 'growth', started_at: (isNaN(d.getTime()) ? new Date() : d).toISOString(), data: { weight: n(w), length: n(l), head: n(h) } });
              setW(''); setL(''); setH(''); setAdding(false);
            }} />
            <Btn kind="ghost" label="Cancel" style={{ flex: 1 }} onPress={() => setAdding(false)} />
          </Row>
        </View>
      ) : <Btn kind="ghost" label="+ Add measurement" onPress={() => setAdding(true)} />)}
    </Card>
  );
}
