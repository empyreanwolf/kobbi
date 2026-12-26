import React, { useMemo, useState } from 'react';
import { Linking, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Chip, Confirm, DateTimeSheet, Empty, Field, Header, Keypad, Link, ListRow, Row, Seg, Sheet, Stat, T, Toggle, afterSheet, fmtDate, fmtWhen, useTheme } from './ui';
import { GrowthChart } from './growth';
import { ClinicFinder } from './clinics';
import { DAY, dayTotals, describe, memberName, onDay } from './records';
import { contextualTips } from './wellbeing';
import { savePhoto, PhotoImage, photoOf } from './photos';
import { autoBackup } from './backup';
import { reportHtml, ReportOpts } from './export';
import { SUPPORT_RESOURCES } from './rest';
import { localDay } from './personal';
import { Ev } from './types';

type Metric = 'weight' | 'length' | 'head';
const MLABEL: Record<Metric, string> = { weight: 'Weight', length: 'Length', head: 'Head circ.' };
const UNIT: Record<Metric, string> = { weight: 'kg', length: 'cm', head: 'cm' };
const WHO: Record<Metric, 'wfa' | 'lhfa' | 'hcfa'> = { weight: 'wfa', length: 'lhfa', head: 'hcfa' };
const points = (evs: Ev[], m: Metric) => evs.filter((e) => e.type === 'growth' && e.data?.[m]).map((e) => ({ e, v: Number(e.data[m]) }));

/** Recorded measurements only — no population ranking. */
function MiniChart({ pts, unit }: { pts: { e: Ev; v: number }[]; unit: string }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 560) - 72;
  const h = 150;
  const list = [...pts].reverse().slice(-10);
  if (list.length < 2) return <T sub size={13}>{list.length ? `${list[0].v} ${unit} on ${fmtDate(list[0].e.started_at)}. The line appears after two measurements.` : 'No measurements yet.'}</T>;
  const xs = list.map((p) => new Date(p.e.started_at).getTime());
  const lo = Math.min(...list.map((p) => p.v)), hi = Math.max(...list.map((p) => p.v));
  const pad = (hi - lo || 1) * 0.15;
  const X = (x: number) => 20 + ((x - xs[0]) / (xs[xs.length - 1] - xs[0] || 1)) * (w - 40);
  const Y = (v: number) => h - 24 - ((v - lo + pad) / (hi - lo + 2 * pad)) * (h - 44);
  return (
    <Svg width={w} height={h}>
      <Line x1={20} y1={h - 24} x2={w - 20} y2={h - 24} stroke={t.border} />
      <Polyline points={list.map((p, i) => `${X(xs[i])},${Y(p.v)}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={3} />
      {list.map((p, i) => (
        <React.Fragment key={p.e.id}>
          <Circle cx={X(xs[i])} cy={Y(p.v)} r={5} fill={t.ink} />
          {i === 0 || i === list.length - 1 || list.length <= 4 ? <SvgText x={X(xs[i])} y={Y(p.v) - 10} fill={t.text} fontSize={11} textAnchor="middle">{p.v}</SvgText> : null}
        </React.Fragment>
      ))}
      <SvgText x={20} y={h - 6} fill={t.sub} fontSize={10}>{new Date(xs[0]).toLocaleDateString([], { day: 'numeric', month: 'short' })}</SvgText>
      <SvgText x={w - 20} y={h - 6} fill={t.sub} fontSize={10} textAnchor="end">{new Date(xs[xs.length - 1]).toLocaleDateString([], { day: 'numeric', month: 'short' })}</SvgText>
    </Svg>
  );
}

export function JourneyScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [tab, setTab] = useState<'growth' | 'milestones' | 'memories'>('growth');
  if (!k.family) return null;
  return (
    <Page>
      <Header title={`${k.family.baby_name}’s journey`} />
      <Seg options={[['growth', 'Growth'], ['milestones', 'Milestones'], ['memories', 'Memories']]} value={tab} onChange={setTab} />
      <ListRow icon="📚" title="Parent resources" sub="Guides, support lines and Singapore benefits" onPress={() => nav.push('resources')} />
      {tab === 'growth' ? <Growth /> : tab === 'milestones' ? <Milestones /> : <Memories />}
    </Page>
  );
}

function Growth() {
  const k = useKobbi();
  const nav = useNav();
  const { width } = useWindowDimensions();
  const [m, setM] = useState<Metric>('weight');
  const [who, setWho] = useState(false);
  const f = k.family!;
  const latest = (x: Metric) => points(k.events, x)[0]?.v ?? (x === 'weight' ? f.birth_weight : x === 'length' ? f.birth_length : null);
  return (
    <>
      <Row>
        {(['weight', 'length', 'head'] as Metric[]).map((x) => (
          <Pressable key={x} onPress={() => setM(x)} style={{ flex: 1 }}>
            <Stat label={MLABEL[x]} value={latest(x) ? `${latest(x)} ${UNIT[x]}` : '—'} sub={m === x ? 'Showing' : undefined} />
          </Pressable>
        ))}
      </Row>
      <Card>
        <MiniChart pts={points(k.events, m)} unit={UNIT[m]} />
        {f.baby_sex ? <Toggle title="WHO reference lines" sub="Optional · shows the 3rd–97th percentile band" value={who} onChange={setWho} /> : null}
        {who && f.baby_sex ? <GrowthChart metric={WHO[m]} sex={f.baby_sex} birth={f.baby_birth} evs={k.events} width={Math.min(width, 560) - 72} /> : null}
      </Card>
      <Row>
        {k.canLog ? <Btn testID="add-measure" label="Add measurement" style={{ flex: 1 }} onPress={() => nav.push('measure', { metric: m })} /> : null}
        <Btn label="History" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('measureHistory', { metric: m })} />
      </Row>
      <ListRow icon="🏥" title="Care & Clinics Nearby" sub="Nearest clinics and emergency · Search 401 GPs" onPress={() => nav.push('clinics')} />
      <Row>
        <Btn label="Care tips" kind="ghost" style={{ flex: 1 }} onPress={() => nav.push('tips')} />
        <Btn label="Doctor report" kind="ghost" style={{ flex: 1 }} onPress={() => nav.push('visit')} />
      </Row>
    </>
  );
}

export function MeasureScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const edit: Ev | undefined = nav.params?.edit;
  const [m, setM] = useState<Metric>(nav.params?.metric ?? 'weight');
  const [val, setVal] = useState(edit ? String(edit.data?.[m] ?? '') : '');
  const [imperial, setImperial] = useState(false);
  const [when, setWhen] = useState(edit ? new Date(edit.started_at) : new Date());
  const [note, setNote] = useState(edit?.note ?? '');
  const [time, setTime] = useState(false);
  const [dup, setDup] = useState<Ev | null>(null);
  const unit = imperial ? (m === 'weight' ? 'lb' : 'in') : UNIT[m];
  const raw = Number(val);
  const metric = imperial ? (m === 'weight' ? raw * 0.453592 : raw * 2.54) : raw;
  const value = Math.round(metric * 100) / 100;
  const [lo, hi] = m === 'weight' ? [0.4, 30] : m === 'length' ? [25, 130] : [20, 60];
  const ok = val !== '' && !val.endsWith('.') && value >= lo && value <= hi;
  const save = async (replace?: Ev) => {
    const data = { [m]: value };
    const saved = edit
      ? await k.updateEvent(edit.id, { started_at: when.toISOString(), note: note.trim() || null, data: { ...edit.data, ...data } })
      : await k.addEvent({ type: 'growth', started_at: when.toISOString(), note: note.trim() || null, data });
    if (!saved) return;
    if (replace && replace.id !== edit?.id) await k.deleteEvent(replace.id);
    k.say(`${MLABEL[m]} saved`);
    nav.pop();
  };
  return (
    <Page>
      <Header title={edit ? 'Edit measurement' : 'Add measurement'} onBack={nav.pop} />
      {!edit ? <Seg options={[['weight', 'Weight'], ['length', 'Length'], ['head', 'Head circ.']]} value={m} onChange={(x) => { setM(x); setVal(''); }} /> : null}
      <Card style={{ alignItems: 'center' }}>
        <T sub>{MLABEL[m]}</T>
        <Text testID="measure-value" style={{ color: t.text, fontSize: 44, fontWeight: '800' }}>{val || '—'} {unit}</Text>
        {imperial && val ? <T sub>= {value} {UNIT[m]}</T> : null}
        {val && !val.endsWith('.') && !ok ? <T sub size={13}>Check the value — {MLABEL[m].toLowerCase()} is usually {lo}–{hi} {UNIT[m]}.</T> : null}
      </Card>
      <Keypad value={val} onChange={setVal} maxLen={6} decimals={2} />
      <Row>
        <Btn small label={`Change unit (${imperial ? UNIT[m] : m === 'weight' ? 'lb' : 'in'})`} kind="ghost" style={{ flex: 1 }} onPress={() => { setImperial(!imperial); setVal(''); }} />
      </Row>
      <ListRow title="Measured on" sub={fmtWhen(when)} onPress={() => setTime(true)} />
      <Field label="Notes" placeholder="Optional · e.g. clinic visit" value={note} onChangeText={setNote} />
      <Btn testID="save-measure" label={`Save ${MLABEL[m].toLowerCase()}`} disabled={!ok || !k.canLog} onPress={() => {
        const same = !edit && points(k.events, m).find((p) => onDay(p.e.started_at, when))?.e;
        if (same) setDup(same);
        else save();
      }} />
      <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      <Sheet visible={!!dup} title="Already measured that day" onClose={() => setDup(null)}>
        <T>{dup ? `${dup.data?.[m]} ${UNIT[m]} was recorded ${fmtWhen(dup.started_at)} by ${memberName(k.members, dup.member_id)}.` : ''}</T>
        <Btn label="Replace it" onPress={() => { const d = dup!; setDup(null); save(d); }} />
        <Btn label="Keep both" kind="soft" onPress={() => { setDup(null); save(); }} />
      </Sheet>
    </Page>
  );
}

export function MeasureHistoryScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [m, setM] = useState<Metric>(nav.params?.metric ?? 'weight');
  const [sel, setSel] = useState<Ev | null>(null);
  const [del, setDel] = useState(false);
  const pts = points(k.events, m);
  return (
    <Page>
      <Header title="Measurement history" onBack={nav.pop} />
      <Seg options={[['weight', 'Weight'], ['length', 'Length'], ['head', 'Head circ.']]} value={m} onChange={setM} />
      <Card><MiniChart pts={pts} unit={UNIT[m]} /></Card>
      {pts.map((p) => <ListRow key={p.e.id} title={`${fmtDate(p.e.started_at)} · ${p.v} ${UNIT[m]}`} sub={`Recorded by ${memberName(k.members, p.e.member_id)}${p.e.note ? ` · ${p.e.note}` : ''}`} onPress={k.canLog ? () => setSel(p.e) : undefined} />)}
      {!pts.length ? <Empty text="No measurements yet." /> : null}
      {k.canLog ? <Btn label={`Add ${MLABEL[m].toLowerCase()}`} onPress={() => nav.push('measure', { metric: m })} /> : null}
      <Sheet visible={!!sel} title="Edit selected entry" onClose={() => setSel(null)}>
        <T>{sel ? `${sel.data?.[m]} ${UNIT[m]} · ${fmtWhen(sel.started_at)}` : ''}</T>
        <Btn label="Correct value or date" onPress={() => { const e = sel!; setSel(null); afterSheet(() => nav.push('measure', { metric: m, edit: e })); }} />
        <Btn label="Delete entry" kind="ghost" onPress={() => setDel(true)} />
        <Confirm visible={del} title="Delete this measurement?" yes="Delete" danger onNo={() => setDel(false)} onYes={async () => { await k.deleteEvent(sel!.id); setDel(false); setSel(null); }} />
      </Sheet>
    </Page>
  );
}

/* ---------------- milestones ---------------- */
const CATS = [
  { key: 'movement', icon: '🤸', name: 'Movement', ex: ['Rolling or reaching', 'Holding head up', 'Sitting', 'Crawling', 'First steps'] },
  { key: 'thinking', icon: '🧩', name: 'Thinking & learning', ex: ['Exploring cause and effect', 'Following a toy', 'Finding a hidden toy'] },
  { key: 'language', icon: '🗣️', name: 'Language', ex: ['Cooing', 'Babbling', 'Repeated sound', 'First meaningful word'] },
  { key: 'social', icon: '😊', name: 'Social & emotional', ex: ['Sharing a smile', 'First laugh', 'Waving bye-bye'] },
];

function Milestones() {
  const k = useKobbi();
  const [cat, setCat] = useState<(typeof CATS)[number] | null>(null);
  const [custom, setCustom] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState(new Date());
  const [photo, setPhoto] = useState<string | null>(null);
  const [time, setTime] = useState(false);
  const [busy, setBusy] = useState(false);
  const saved = k.events.filter((e) => e.type === 'milestone');
  const open = (c: (typeof CATS)[number] | null) => {
    setCat(c);
    setCustom(!c);
    setTitle('');
    setNote('');
    setPhoto(null);
    setWhen(new Date());
  };
  return (
    <>
      <T bold>Capture a first</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {['First smile', 'First roll', 'First laugh', 'First solid', 'First tooth'].map((x) => (
          <Chip key={x} small label={x} onPress={() => { open(null); setTitle(x); }} />
        ))}
      </Row>
      {CATS.map((c) => <ListRow key={c.key} icon={c.icon} title={c.name} sub={c.ex[0]} onPress={() => open(c)} />)}
      <Row>
        <Btn label="Custom milestone" kind="soft" style={{ flex: 1 }} onPress={() => open(null)} />
      </Row>
      <T bold>Saved firsts</T>
      {saved.map((e) => (
        <Card key={e.id}>
          <T bold>⭐ {e.subtype}</T>
          <T sub size={13}>{fmtDate(e.started_at)} · {memberName(k.members, e.member_id)}{e.note ? ` · ${e.note}` : ''}</T>
          {photoOf(e.data) ? <PhotoImage photo={photoOf(e.data)} style={{ width: '100%', height: 200, borderRadius: 14 }} /> : null}
        </Card>
      ))}
      {!saved.length ? <Empty text="Examples aren't tied to an age — record what you notice, when you notice it." /> : null}
      <Sheet visible={!!cat || custom} title={cat ? cat.name : 'Custom milestone'} onClose={() => { setCat(null); setCustom(false); }}>
        {cat ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{cat.ex.map((x) => <Chip key={x} label={x} on={title === x} onPress={() => setTitle(x)} />)}</View> : null}
        <Field label="What happened?" placeholder="e.g. First laugh at the cat" value={title} onChangeText={setTitle} />
        <Field label="Note (optional)" value={note} onChangeText={setNote} />
        <ListRow title="When" sub={fmtWhen(when)} onPress={() => setTime(true)} />
        <Btn kind="ghost" label={photo ? 'Photo added ✓ · change' : 'Add a photo (optional)'} onPress={async () => {
          const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
          if (!r.canceled) setPhoto(r.assets[0].uri);
        }} />
        <Btn testID="save-first" label={busy ? 'Saving…' : 'Save first'} disabled={!title.trim() || busy || !k.canLog} onPress={async () => {
          setBusy(true);
          const ph = photo ? await savePhoto(photo, k.family!.id).catch(() => null) : null;
          if (photo && !ph) { setBusy(false); k.fail('The photo could not be saved. Retry or remove the photo.'); return; }
          if (!await k.addEvent({ type: 'milestone', subtype: title.trim(), started_at: when.toISOString(), note: note.trim() || null, data: { category: cat?.key ?? 'custom', photo: ph } })) { setBusy(false); return; }
          autoBackup(k, ph, 'milestone', `${when.toISOString().slice(0, 10)}-${title.trim().replace(/[^\w -]/g, '')}.jpg`, photo ?? undefined);
          setBusy(false);
          setCat(null);
          setCustom(false);
        }} />
        <T sub size={12} center>A saved first is a dated observation, not a developmental assessment.</T>
        <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      </Sheet>
    </>
  );
}

function Memories() {
  const k = useKobbi();
  const nav = useNav();
  const photos = k.events.filter((e) => e.type === 'photo' || (e.type === 'milestone' && e.data?.photo)).slice(0, 9);
  return (
    <>
      <ListRow icon="📷" title="LittleCam Gallery" sub="Monthly portraits · months 01–12" onPress={() => nav.push('gallery')} />
      <ListRow icon="🖼️" title="Create a portrait" onPress={() => nav.push('portrait')} />
      <ListRow testID="open-studio" icon="🎨" title="Baby Studio" sub="Scenes, costumes and first-year posters" onPress={() => nav.push('studio')} />
      <ListRow icon="📦" title="Export memories" sub="Collage or year-one summary" onPress={() => nav.push('exportMemories')} />
      <T bold>Recent photos</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {photos.map((e) => <PhotoImage key={e.id} photo={photoOf(e.data)} style={{ width: '32%', aspectRatio: 1, borderRadius: 12 }} />)}
      </View>
      {!photos.length ? <Empty text="Photos you add to milestones and the gallery appear here." /> : null}
    </>
  );
}

/* ---------------- doctor visit ---------------- */
export function VisitScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [days, setDays] = useState(7);
  const [o, setO] = useState<ReportOpts>({ care: true, growth: true, symptoms: false, development: false, output: false, questions: '' });
  return (
    <Page>
      <Header title="Visit summary" onBack={nav.pop} />
      <T sub>A parent-prepared summary to help organise a consultation. It is not a doctor-issued report.</T>
      <T bold>Date range</T>
      <Row style={{ flexWrap: 'wrap' }}>{[3, 7, 14, 30].map((d) => <Chip key={d} label={`Last ${d} days`} on={days === d} onPress={() => setDays(d)} />)}</Row>
      <Toggle title="Feeding, diapers and sleep" sub="Daily totals and gaps" value={o.care} onChange={(v) => setO({ ...o, care: v })} />
      <Toggle title="Growth" sub="Dates and units" value={o.growth} onChange={(v) => setO({ ...o, growth: v })} />
      <Toggle title="Symptoms and medicines" sub="Temperatures, drops and notes" value={o.symptoms} onChange={(v) => setO({ ...o, symptoms: v })} />
      <Toggle title="Development" sub="Saved firsts" value={o.development} onChange={(v) => setO({ ...o, development: v })} />
      <Toggle title="Urine and stool details" sub="Only if you choose to include them" value={o.output} onChange={(v) => setO({ ...o, output: v })} />
      <Field label="Questions for the doctor" multiline placeholder="Write them down so you don't forget" value={o.questions} onChangeText={(x) => setO({ ...o, questions: x })} />
      <Btn testID="preview-report" label="Preview report" onPress={() => nav.push('report', { days, o })} />
      <T sub size={12} center>Parent journals, camera images, chats and private photos are never included.</T>
    </Page>
  );
}

export function ReportScreen() {
  const k = useKobbi();
  const nav = useNav();
  const { days, o } = nav.params as { days: number; o: ReportOpts };
  const [table, setTable] = useState(false);
  const [share, setShare] = useState(false);
  const f = k.family!;
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * DAY);
  const dayList = Array.from({ length: days }, (_, i) => new Date(start.getTime() + i * DAY));
  const today = dayTotals(k.events, end);
  const latest = (m: Metric) => points(k.events, m)[0]?.v;
  const html = reportHtml(f, k.events, days, o);
  const out = async (mode: 'save' | 'share') => {
    try {
      if (Platform.OS === 'web') return await Print.printAsync({ html });
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: mode === 'save' ? 'Save PDF' : 'Share report' });
    } catch (e) {
      k.fail(e);
    }
  };
  const cats = [o.care && 'Feeding, diapers and sleep', o.growth && 'Growth', o.symptoms && 'Symptoms and medicines', o.development && 'Development', o.output && 'Urine and stool details'].filter(Boolean) as string[];
  return (
    <Page>
      <Header title="Report preview" onBack={nav.pop} />
      <T bold>{f.baby_name} · {start.toLocaleDateString([], { day: 'numeric', month: 'short' })}–{end.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</T>
      <T sub>Parent summary / {end.toLocaleDateString([], { day: 'numeric', month: 'short' })} is incomplete</T>
      {o.care ? <ListRow title={`Feeding and output · ${end.toLocaleDateString([], { day: 'numeric', month: 'short' })}`} sub={`${today.bottle} mL by bottle · ${today.nursing} nursing · ${today.diapers} changes so far`} /> : null}
      {o.care ? <ListRow title="Sleep · today" sub={`${Math.round(today.sleepMs / 60000 / 60 * 10) / 10} h recorded · check gaps`} /> : null}
      {o.growth ? <ListRow title="Growth" sub={[latest('weight') && `${latest('weight')} kg`, latest('length') && `${latest('length')} cm`, latest('head') && `Head ${latest('head')} cm`].filter(Boolean).join(' · ') || 'No measurements'} /> : null}
      {o.symptoms ? <ListRow title="Symptoms and medicines" sub={`${k.events.filter((e) => (e.type === 'temp' || e.type === 'supplement') && new Date(e.started_at) >= start).length} records`} /> : null}
      {!cats.length ? <Empty text="Nothing selected." /> : null}
      <Row>
        <Btn label="View daily table" kind="soft" style={{ flex: 1 }} onPress={() => setTable(true)} />
        <Btn label="Edit selection" kind="ghost" style={{ flex: 1 }} onPress={nav.pop} />
      </Row>
      <Row>
        <Btn label="Save PDF" style={{ flex: 1 }} onPress={() => out('save')} />
        <Btn label="Review sharing" kind="soft" style={{ flex: 1 }} onPress={() => setShare(true)} />
      </Row>
      <Sheet visible={table} title="Daily table" onClose={() => setTable(false)}>
        {dayList.reverse().map((d) => {
          const x = dayTotals(k.events, d);
          return <ListRow key={d.toDateString()} title={d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} sub={`${x.feeds} feeds · ${x.bottle} mL bottle · ${x.diapers} diapers · ${(x.sleepMs / 3600000).toFixed(1)} h sleep${x.records.length ? '' : ' · no records'}`} />;
        })}
      </Sheet>
      <Sheet visible={share} title="Review sharing" onClose={() => setShare(false)}>
        <T>The report will include:</T>
        {cats.map((c) => <T key={c}>• {c}</T>)}
        <T sub size={13}>You choose the recipient in the next step. Nothing leaves your phone until then.</T>
        <Btn label="Share report" onPress={() => { setShare(false); out('share'); }} />
      </Sheet>
    </Page>
  );
}

export function ClinicsScreen() {
  const k = useKobbi();
  const nav = useNav();
  return (
    <Page>
      <Header title="Care & Clinics Nearby" onBack={nav.pop} />
      <ClinicFinder emergency={k.settings.emergency} />
      <Btn label="Prepare doctor report" kind="soft" onPress={() => nav.push('visit')} />
      <T sub size={12}>A clinic never receives your care log automatically.</T>
    </Page>
  );
}

/* ---------------- care tips ---------------- */
const STATIC_TIPS: Record<'feeding' | 'sleep' | 'wellbeing', { title: string; body: string; url?: string; src?: string }[]> = {
  feeding: [
    { title: 'Breast milk storage', body: 'Fridge up to 4 days, freezer best within 6 months. Thawed milk: use within 24 hours and don’t refreeze.', url: 'https://www.cdc.gov/breastfeeding/breast-milk-preparation-and-storage/handling-breastmilk.html', src: 'US CDC' },
  ],
  sleep: [
    { title: 'Safe sleep basics', body: 'Back to sleep, on a firm flat surface, in the cot with nothing else in it.', url: 'https://www.nichd.nih.gov/sts', src: 'NIH Safe to Sleep' },
  ],
  wellbeing: [
    { title: 'Feeling low for more than two weeks?', body: 'Postnatal depression is common and treatable. Talk to your doctor, or reach out for support any time.', src: 'KKH' },
  ],
};
export function TipsScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [tab, setTab] = useState<'feeding' | 'sleep' | 'wellbeing'>('feeding');
  const ctx = contextualTips(k.events, k.family!.baby_birth).filter((x) => !k.settings.dismissedTips.includes(x.key + localDay()));
  const mine = ctx.filter((x) => (tab === 'feeding' ? ['cluster', 'engorge', 'tummy'] : tab === 'sleep' ? ['witching', 'night'] : []).includes(x.key));
  return (
    <Page>
      <Header title="Care tips" onBack={nav.pop} />
      <ListRow title="All parent resources" sub="Find and save guides for your family" onPress={() => nav.push('resources')} />
      <Seg options={[['feeding', 'Feeding'], ['sleep', 'Sleep'], ['wellbeing', 'Wellbeing']]} value={tab} onChange={setTab} />
      {mine.map((tip) => (
        <Card key={tip.key}>
          <T sub size={12}>Why this is here · related to recent entries</T>
          <T bold>{tip.icon} {tip.title}</T>
          <T sub size={13}>{tip.body}</T>
          <Row style={{ justifyContent: 'space-between' }}>
            <Link label="Dismiss tip" center={false} onPress={() => k.setSettings({ dismissedTips: [...k.settings.dismissedTips.slice(-30), tip.key + localDay()] })} />
            <Link label="Review recent entries" center={false} onPress={() => nav.reset('log')} />
          </Row>
        </Card>
      ))}
      {STATIC_TIPS[tab].map((s) => (
        <Card key={s.title}>
          <T bold>{s.title}</T>
          <T sub size={13}>{s.body}</T>
          {s.url ? <Link center={false} label={`Open ${s.src}`} onPress={() => Linking.openURL(s.url!)} /> : s.src ? <T sub size={12}>Source: {s.src}</T> : null}
        </Card>
      ))}
      {tab === 'wellbeing' ? SUPPORT_RESOURCES.map((r) => <ListRow key={r.name} title={r.name} sub={r.detail} onPress={() => Linking.openURL(r.phone ? `tel:${r.phone}` : r.url!)} />) : null}
      <Btn label="Find nearby care" kind="soft" onPress={() => nav.push('clinics')} />
      <T sub size={12}>General information only — not medical advice. Contact your doctor with any concern.</T>
    </Page>
  );
}

export { describe };
