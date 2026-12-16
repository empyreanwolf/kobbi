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

/** Local "YYYY-MM-DD HH:MM" (not UTC). */
const pad = (n: number) => String(n).padStart(2, '0');
const localStamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Parse a measurement and catch the common unit slips (grams typed as kg, mm as cm). */
function parseMeasure(raw: string, kind: 'weight' | 'length' | 'head'): { v?: number; err?: string } {
  if (!raw.trim()) return {};
  let v = Number(raw.replace(',', '.').replace(/[^\d.]/g, ''));
  if (!isFinite(v) || v <= 0) return { err: `Check the ${kind} — it doesn't look like a number.` };
  if (kind === 'weight' && v > 100) v = v / 1000; // 4250 g → 4.25 kg
  if ((kind === 'length' || kind === 'head') && v > 200) v = v / 10; // mm → cm
  const [lo, hi] = kind === 'weight' ? [0.4, 30] : kind === 'length' ? [25, 130] : [20, 60];
  if (v < lo || v > hi) return { err: `${kind === 'weight' ? 'Weight' : kind === 'length' ? 'Length' : 'Head'} of ${v} ${kind === 'weight' ? 'kg' : 'cm'} looks unusual — please check the units.` };
  return { v: Math.round(v * 100) / 100 };
}

export function GrowthCard() {
  const { family, events, addEvent, canLog, updateFamily } = useKobbi();
  const { width } = useWindowDimensions();
  const [metric, setMetric] = useState<Metric>('wfa');
  const [adding, setAdding] = useState(false);
  const [w, setW] = useState('');
  const [l, setL] = useState('');
  const [h, setH] = useState('');
  const [when, setWhen] = useState(localStamp());
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
                const src = events.find((e) => e.type === 'growth' && e.data?.[m.field]);
                const v = src?.data?.[m.field];
                const dd = src ? ageDays(family.baby_birth, new Date(src.started_at).getTime()) : days;
                return (
                  <View key={m.k} style={{ alignItems: 'center' }}>
                    <T sub size={12}>{m.label}</T>
                    <T bold>{v ? `${v} ${m.unit}` : '—'}</T>
                    <T sub size={12}>{v ? fmtPct(percentileOf(m.k, Number(v), sex, dd)) : ''}</T>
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
          {err && <T size={13} style={{ color: '#C0563F' }}>⚠️ {err}</T>}
          <Row>
            <Btn label={saving ? 'Saving…' : 'Save'} style={{ flex: 1 }} disabled={!(w || l || h) || saving} onPress={async () => {
              const [pw, pl, ph] = [parseMeasure(w, 'weight'), parseMeasure(l, 'length'), parseMeasure(h, 'head')];
              const bad = pw.err || pl.err || ph.err;
              if (bad) return setErr(bad);
              const d = new Date(when.trim().replace(' ', 'T'));
              if (isNaN(d.getTime()) || d.getTime() > Date.now() + 3600_000) return setErr('Check the date & time (YYYY-MM-DD HH:MM, not in the future).');
              if (d.getTime() < new Date(family.baby_birth + 'T00:00:00').getTime()) return setErr('That date is before the birth date.');
              setErr(null);
              setSaving(true);
              await addEvent({ type: 'growth', started_at: d.toISOString(), data: { weight: pw.v, length: pl.v, head: ph.v } });
              setSaving(false);
              setW(''); setL(''); setH(''); setWhen(localStamp()); setAdding(false);
            }} />
            <Btn kind="ghost" label="Cancel" style={{ flex: 1 }} onPress={() => setAdding(false)} />
          </Row>
        </View>
      ) : <Btn kind="ghost" label="+ Add measurement" onPress={() => setAdding(true)} />)}
    </Card>
  );
}
