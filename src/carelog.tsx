import { sleptOn } from './calendar';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Chip, Confirm, DateTimeSheet, Empty, Field, Header, Link, ListRow, MlInput, MonthGrid, Row, Seg, Sheet, Stat, T, Tile, fmtDate, fmtWhen, sameDay, useTheme, useTick } from './ui';
import { Batch, CARE_TYPES, DAY, activeBatches, dayTotals, eventsOn, describe, fmtClock, fmtMin, freshness, memberName, onDay, remaining, STORAGE_SOURCE } from './records';
import { DiaperSheet, PastSleepSheet, StartSleepSheet, WakeSheet } from './flows';
import { activeSleep } from './reminders';
import { STORAGE_SHEET } from './wellbeing';
import { MonitorPanel } from './monitor';
import { RestPanel } from './rest';
import { Ev } from './types';

const careOnly = (evs: Ev[]) => evs.filter((e) => CARE_TYPES.has(e.type));
/** Records for a day, including a sleep that started the evening before and ended on this day. */
const recordsOn = (evs: Ev[], d: Date) => careOnly(evs).filter((e) => e.type === 'sleep' ? sleptOn(e, d) : onDay(e.started_at, d));

function RecordRow({ e }: { e: Ev }) {
  const k = useKobbi();
  const nav = useNav();
  const d = describe(e);
  return <ListRow icon={d.icon} title={d.title} sub={`${fmtClock(e.started_at)} · ${memberName(k.members, e.member_id)}${d.detail ? ` · ${d.detail}` : ''}`} onPress={() => nav.push('editRecord', { id: e.id })} />;
}

/* ---------------- Care Log tab ---------------- */
export function CareLogScreen() {
  useTick(60_000);
  const k = useKobbi();
  const nav = useNav();
  const [tab, setTab] = useState<'today' | 'history' | 'calendar'>(nav.params?.tab ?? 'today');
  const [day, setDay] = useState(new Date());
  if (!k.family) return null;
  return (
    <Page>
      <Header title="Care Log" />
      <Seg options={[['today', 'Today'], ['history', 'History'], ['calendar', 'Calendar']]} value={tab} onChange={setTab} />
      {tab === 'today' ? <Today /> : tab === 'history' ? <History day={day} setDay={setDay} /> : <Calendar openDay={(d) => { setDay(d); setTab('history'); }} />}
    </Page>
  );
}

function Today() {
  const k = useKobbi();
  const nav = useNav();
  const now = new Date();
  const tot = dayTotals(k.events, now);
  const recent = recordsOn(k.events, now).slice(0, 8);
  return (
    <>
      <T bold size={17}>{k.family!.baby_name} / {now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T>
      <Card onPress={() => nav.push('milkSummary')}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold>Milk Summary</T>
          <T sub>›</T>
        </Row>
        <Row>
          <View style={{ flex: 1 }}><T sub size={12}>Bottle intake</T><T bold size={22}>{tot.bottle} mL</T></View>
          <View style={{ flex: 1 }}><T sub size={12}>Pumped milk</T><T bold size={22}>{tot.pumped} mL</T></View>
        </Row>
      </Card>
      <Row>
        <Stat label="Sleep" value={fmtMin(tot.sleepMs)} onPress={() => nav.push('sleep')} />
        <Stat label="Nursing" value={String(tot.nursing)} sub="sessions" />
        <Stat label="Diapers" value={String(tot.diapers)} sub="changes" />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        <Chip small label="🌙 Sleep" onPress={() => nav.push('sleep')} />
        {k.settings.stashOn ? <Chip small label="🧊 Stash Pantry" onPress={() => nav.push('stash')} /> : null}
        <Chip small label="💡 Care tips" onPress={() => nav.push('tips')} />
        <Chip small label="☀️ Drops" onPress={() => nav.push('supplements')} />
      </Row>
      <T bold>Recent</T>
      {recent.length ? recent.map((e) => <RecordRow key={e.id} e={e} />) : <Empty text="No care recorded today yet." />}
      {k.canLog ? <Btn testID="add-entry" label="+ Add entry" onPress={() => nav.push('addEntry')} /> : null}
    </>
  );
}

function History({ day, setDay }: { day: Date; setDay: (d: Date) => void }) {
  const k = useKobbi();
  const nav = useNav();
  const [f, setF] = useState<'all' | 'feed' | 'sleep' | 'diaper'>('all');
  const [cal, setCal] = useState(false);
  const [month, setMonth] = useState(day);
  const list = recordsOn(k.events, day).filter((e) => f === 'all' || describe(e).kind === f);
  const shift = (n: number) => {
    const d = new Date(day);
    d.setDate(d.getDate() + n);
    if (d <= new Date()) setDay(d);
  };
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable accessibilityLabel="Previous day" onPress={() => shift(-1)} hitSlop={12}><T size={26}>‹</T></Pressable>
        <Pressable onPress={() => { setMonth(day); setCal(true); }}><T bold size={17}>{sameDay(day, new Date()) ? 'Today' : day.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T></Pressable>
        <Pressable accessibilityLabel="Next day" onPress={() => shift(1)} hitSlop={12}><T size={26} style={{ opacity: sameDay(day, new Date()) ? 0.3 : 1 }}>›</T></Pressable>
      </Row>
      <Seg options={[['all', 'All'], ['feed', 'Feed'], ['sleep', 'Sleep'], ['diaper', 'Diaper']]} value={f} onChange={setF} />
      {list.length ? list.map((e) => <RecordRow key={e.id} e={e} />) : <Empty text="No records for this day." />}
      {k.canLog ? <Btn label="Add entry" kind="soft" onPress={() => nav.push('addEntry')} /> : null}
      <Sheet visible={cal} title="Choose a day" onClose={() => setCal(false)}>
        <MonthGrid month={month} onMonth={setMonth} selected={day} onSelect={(d) => { setDay(d); setCal(false); }} />
      </Sheet>
    </>
  );
}

function Calendar({ openDay }: { openDay: (d: Date) => void }) {
  const k = useKobbi();
  const [kind, setKind] = useState<'milk' | 'sleep' | 'diaper' | 'growth'>('milk');
  const [month, setMonth] = useState(new Date());
  const [sel, setSel] = useState<Date | null>(null);
  const minute = useTick(60_000);
  const totals = useMemo(() => {
    const m = new Map<string, ReturnType<typeof dayTotals>>();
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let i = 1; i <= days; i++) {
      const d = new Date(month.getFullYear(), month.getMonth(), i);
      if (+d > minute) break;
      m.set(d.toDateString(), dayTotals(k.events, d));
    }
    return m;
  }, [k.events, month, minute]);
  const growthOn = (d: Date) => totals.get(d.toDateString())?.records.find(e => e.type === 'growth');
  const cell = (d: Date) => {
    const x = totals.get(d.toDateString());
    if (!x) return null;
    if (kind === 'milk') return x.bottle ? String(x.bottle) : null;
    if (kind === 'sleep') return x.sleepMs ? `${(x.sleepMs / 3600000).toFixed(1)}h` : null;
    if (kind === 'diaper') return x.diapers ? String(x.diapers) : null;
    const g = growthOn(d);
    return g ? (g.data?.weight ? `${g.data.weight}kg` : '•') : null;
  };
  const selT = sel ? totals.get(sel.toDateString()) : undefined;
  return (
    <>
      <Seg options={[['milk', 'Milk'], ['sleep', 'Sleep'], ['diaper', 'Diaper'], ['growth', 'Growth']]} value={kind} onChange={setKind} />
      <T sub size={12}>{kind === 'milk' ? 'Bottle intake recorded each day (mL) — not pump volume.' : kind === 'sleep' ? 'Hours of sleep recorded.' : kind === 'diaper' ? 'Diaper changes recorded.' : 'Days with a measurement.'} Blank means nothing recorded, not zero.</T>
      <Card><MonthGrid month={month} onMonth={setMonth} selected={sel} onSelect={setSel} cell={cell} /></Card>
      {sel ? (
        <Card>
          <T bold>{sel.toLocaleDateString([], { day: 'numeric', month: 'short' })} · {kind === 'milk' ? `${selT?.bottle ?? 0} mL bottle · ${selT?.pumped ?? 0} mL pumped` : kind === 'sleep' ? fmtMin(selT?.sleepMs ?? 0) : kind === 'diaper' ? `${selT?.diapers ?? 0} changes` : growthOn(sel) ? describe(growthOn(sel)!).title : 'No measurement'}</T>
          <Btn small label="Open selected day" onPress={() => openDay(sel)} />
        </Card>
      ) : null}
    </>
  );
}

/* ---------------- Milk summary ---------------- */
export function MilkSummaryScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [day, setDay] = useState(new Date());
  const [pick, setPick] = useState(false);
  const [month, setMonth] = useState(new Date());
  const [cal, setCal] = useState(false);
  const tot = dayTotals(k.events, day);
  const recs = tot.records.filter((e) => e.type === 'feed' || e.type === 'pump');
  return (
    <Page>
      <Header title="Milk Summary" onBack={nav.pop} />
      <ListRow title="Date" sub={fmtDate(day)} onPress={() => { setMonth(day); setPick(true); }} />
      <Row>
        <Stat label="Bottle intake · consumed" value={`${tot.bottle} mL`} sub={tot.nursingMeasured ? `+ ${tot.nursingMeasured} mL measured at the breast` : undefined} />
        <Stat label="Milk pump · expressed" value={`${tot.pumped} mL`} />
      </Row>
      <T sub size={12}>Consumed and expressed milk are kept separate. Nursing time is never converted into a volume.</T>
      <T bold>Daily records</T>
      {recs.length ? recs.map((e) => <RecordRow key={e.id} e={e} />) : <Empty text="No milk records this day." />}
      <Btn label={cal ? 'Hide milk calendar' : 'View milk calendar'} kind="soft" onPress={() => setCal(!cal)} />
      {cal ? (
        <Card>
          <MonthGrid month={month} onMonth={setMonth} selected={day} onSelect={setDay} cell={(d) => { const b = dayTotals(k.events, d).bottle; return b ? String(b) : null; }} />
        </Card>
      ) : null}
      <Sheet visible={pick} title="Choose a date" onClose={() => setPick(false)}>
        <MonthGrid month={month} onMonth={setMonth} selected={day} onSelect={(d) => { setDay(d); setPick(false); }} />
      </Sheet>
    </Page>
  );
}

/* ---------------- Add entry ---------------- */
export function AddEntryScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [sheet, setSheet] = useState<null | 'diaper' | 'sleep' | 'wake' | 'past'>(null);
  const sleeping = activeSleep(k.events);
  return (
    <Page>
      <Header title="Add Care Entry" onBack={nav.pop} sub={<T sub>Choose an activity to record.</T>} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
        <Tile icon="🍼" label="Bottle feeding" onPress={() => nav.replace('bottle')} />
        <Tile icon="🤱" label="Nursing" onPress={() => nav.replace('nursing')} />
        <Tile icon="💧" label="Milk pump" onPress={() => nav.replace('pump')} />
        <Tile icon="🧷" label="Diaper" onPress={() => setSheet('diaper')} />
        <Tile icon="🌙" label={sleeping ? 'Wake up' : 'Sleep'} onPress={() => setSheet(sleeping ? 'wake' : 'sleep')} />
        <Tile icon="🕰️" label="Past sleep" onPress={() => setSheet('past')} />
        <Tile icon="🌡️" label="Temperature" onPress={() => nav.replace('quick', { tab: 'temp' })} />
        <Tile icon="☀️" label="Drops" onPress={() => nav.replace('supplements')} />
        <Tile icon="🥣" label="Solids" onPress={() => nav.replace('quick', { tab: 'solid' })} />
        <Tile icon="🧊" label="Milk storage" onPress={() => { if (!k.settings.stashOn) k.setSettings({ stashOn: true }); nav.replace('stash'); }} />
        <Tile icon="⚖️" label="Measurement" onPress={() => nav.replace('measure', { metric: 'weight' })} />
        <Tile icon="📝" label="Note" onPress={() => nav.replace('quick', { tab: 'note' })} />
      </View>
      <Btn label="Cancel" kind="ghost" onPress={nav.pop} />
      <DiaperSheet visible={sheet === 'diaper'} onClose={() => setSheet(null)} />
      <StartSleepSheet visible={sheet === 'sleep'} onClose={() => setSheet(null)} />
      <WakeSheet visible={sheet === 'wake'} onClose={() => setSheet(null)} />
      <PastSleepSheet visible={sheet === 'past'} onClose={() => setSheet(null)} />
    </Page>
  );
}

/* ---------------- Edit record ---------------- */
export function EditRecordScreen() {
  const k = useKobbi();
  const nav = useNav();
  const e = k.events.find((x) => x.id === nav.params?.id);
  const [ml, setMl] = useState(e?.ml ?? 0);
  const [when, setWhen] = useState(e ? new Date(e.started_at) : new Date());
  const [note, setNote] = useState(e?.note ?? '');
  const [c, setC] = useState(String(e?.data?.c ?? ''));
  const [time, setTime] = useState(false);
  const [del, setDel] = useState(false);
  const [sheet, setSheet] = useState<null | 'diaper' | 'sleep'>(null);
  if (!e) return (<Page><Header title="Record" onBack={nav.pop} /><Empty text="This record was deleted." /></Page>);
  const d = describe(e);
  const who = memberName(k.members, e.member_id);
  const can = k.canLog;
  const amount = (e.type === 'feed' && e.subtype !== 'nursing') || e.type === 'pump';
  const save = async () => {
    const p: Partial<Ev> = { started_at: when.toISOString(), note: note.trim() || null };
    if (amount) p.ml = ml;
    if (e.type === 'temp') p.data = { ...e.data, c: Number(c) };
    if (e.type === 'feed' && e.subtype === 'combo' && amount && ml !== e.ml) p.data = { ...e.data, breast_ml: undefined, formula_ml: undefined, split: 'total' };
    if (e.ended_at && e.type !== 'sleep') p.ended_at = new Date(new Date(e.ended_at).getTime() + (when.getTime() - new Date(e.started_at).getTime())).toISOString();
    if (!await k.updateEvent(e.id, p)) return;
    k.say('Changes saved');
    nav.pop();
  };
  return (
    <Page>
      <Header title="Edit record" onBack={nav.pop} />
      <Card>
        <T bold size={18}>{d.icon} {d.title.split(' · ')[0]} · {who}</T>
        <T sub>Original entry at {fmtWhen(e.started_at)}</T>
        {d.detail ? <T sub>{d.detail}</T> : null}
      </Card>
      {!can ? <T sub>View only · you can see this record but not change it.</T> : e.type === 'diaper' ? (
        <Btn label="Edit diaper details" kind="soft" onPress={() => setSheet('diaper')} />
      ) : e.type === 'sleep' ? (
        <Btn label="Edit start and end" kind="soft" onPress={() => setSheet('sleep')} />
      ) : e.type === 'feed' && e.subtype !== 'nursing' ? (
        <Btn label="Edit milk type & split" kind="soft" onPress={() => nav.replace('bottle', { edit: e })} />
      ) : null}
      {can && e.type !== 'diaper' && e.type !== 'sleep' ? (
        <>
          {amount ? <MlInput label="Amount" value={ml} onChange={setMl} /> : null}
          {e.type === 'temp' ? <Field label="Temperature (°C)" keyboardType="decimal-pad" value={c} onChangeText={setC} /> : null}
          <ListRow title="Date and time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
          <Field label="Notes" placeholder="Add context" value={note} onChangeText={setNote} />
          <Btn testID="save-edit" label="Save changes" onPress={save} disabled={e.type === 'temp' && !(Number(c) >= 34 && Number(c) <= 43)} />
        </>
      ) : null}
      {can ? <Btn label="Delete record" kind="ghost" onPress={() => setDel(true)} /> : null}
      <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      <Confirm visible={del} title="Delete this record?" body="It's removed from everyone's Care Log and totals are recalculated." yes="Delete record" danger onNo={() => setDel(false)} onYes={async () => { setDel(false); await k.deleteEvent(e.id); nav.pop(); }} />
      <DiaperSheet visible={sheet === 'diaper'} edit={e} onClose={() => setSheet(null)} />
      <PastSleepSheet visible={sheet === 'sleep'} edit={e} onClose={() => { setSheet(null); }} />
    </Page>
  );
}

/* ---------------- Stash pantry ---------------- */
export function StashScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [add, setAdd] = useState(false);
  const [ml, setMl] = useState(120);
  const [loc, setLoc] = useState<'fridge' | 'freezer'>('freezer');
  const [when, setWhen] = useState(new Date());
  const [time, setTime] = useState(false);
  const [hist, setHist] = useState(false);
  const [rules, setRules] = useState(false);
  const all = activeBatches(k.events);
  const fridge = all.filter((b) => b.data.loc === 'fridge').reduce((a, b) => a + remaining(b), 0);
  const freezer = all.filter((b) => b.data.loc === 'freezer').reduce((a, b) => a + remaining(b), 0);
  const order = [...all].sort((a, b) => (freshness(a).until ?? 9e15) - (freshness(b).until ?? 9e15));
  if (!k.settings.stashOn)
    return (
      <Page>
        <Header title="Stash Pantry" onBack={nav.pop} />
        <T>Milk storage is optional and hidden until you turn it on. You can still log pumping without it.</T>
        <Btn label="Turn on Milk storage" onPress={() => k.setSettings({ stashOn: true })} />
      </Page>
    );
  return (
    <Page>
      <Header title="Stash Pantry" onBack={nav.pop} />
      <ListRow title="Family only · Enabled" sub="Turn off in Me → Feature preferences" onPress={() => nav.push('features')} />
      <Row>
        <Stat label="Fridge" value={`${fridge} mL`} />
        <Stat label="Freezer" value={`${freezer} mL`} />
      </Row>
      <T bold>Use first</T>
      {order.length ? order.map((b) => {
        const f = freshness(b);
        return <ListRow key={b.id} title={`${b.data.label ?? 'Batch'} · ${remaining(b)} mL`} sub={`${b.data.state === 'thawing' ? 'Thawing' : b.data.state === 'thawed' ? 'Thawed' : b.data.loc === 'freezer' ? 'Frozen' : 'In fridge'} · ${fmtDate(b.data.storedAt ?? b.started_at)}${f.expired ? ' · past guidance' : ''}`} onPress={() => nav.push('batch', { id: b.id })} />;
      }) : <Empty text="No stored milk. Choose storage when you save a pump session, or add a batch." />}
      <Row>
        <Btn label="Storage history" kind="ghost" style={{ flex: 1 }} onPress={() => setHist(true)} />
        {k.canLog ? <Btn label="Add batch" kind="soft" style={{ flex: 1 }} onPress={() => setAdd(true)} /> : null}
      </Row>
      {order[0] && k.canLog ? <Btn label="Use stored milk" onPress={() => nav.push('batch', { id: order[0].id })} /> : null}
      <Link label="Storage guidance" onPress={() => setRules(true)} />
      <Sheet visible={add} title="Add batch" onClose={() => setAdd(false)}>
        <Seg options={[['fridge', 'Fridge'], ['freezer', 'Freezer']]} value={loc} onChange={setLoc} />
        <MlInput label="Volume" value={ml} onChange={setMl} />
        <ListRow title="Stored at" sub={fmtWhen(when)} onPress={() => setTime(true)} />
        <Btn label="Add batch" disabled={!ml} onPress={async () => {
          const n = k.events.filter((e) => e.type === 'stash').length + 1;
          if (!await k.addEvent({ type: 'stash', ml, started_at: when.toISOString(), data: { loc, state: loc === 'freezer' ? 'frozen' : 'fresh', label: `Batch ${String(n).padStart(2, '0')}`, storedAt: when.toISOString(), used: [], history: [{ at: new Date().toISOString(), what: `Added ${ml} mL to the ${loc}`, by: k.meId }] } })) return;
          setAdd(false);
        }} />
        <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      </Sheet>
      <Sheet visible={hist} title="Storage history" onClose={() => setHist(false)}>
        {(k.events.filter((e) => e.type === 'stash') as Batch[]).flatMap((b) => (b.data.history ?? []).map((h, i) => ({ ...h, key: b.id + i, label: b.data.label }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40).map((h) => (
          <ListRow key={h.key} title={`${h.label ?? 'Batch'} · ${h.what}`} sub={`${fmtWhen(h.at)} · ${memberName(k.members, h.by)}`} />
        ))}
      </Sheet>
      <Sheet visible={rules} title="Storage guidance" sub={STORAGE_SOURCE} onClose={() => setRules(false)}>
        {STORAGE_SHEET.map(([a, b]) => <ListRow key={a} title={a} sub={b} />)}
        <T sub size={12}>For healthy full-term babies. Follow your own doctor’s advice if it differs.</T>
      </Sheet>
    </Page>
  );
}

export function BatchScreen() {
  const k = useKobbi();
  const nav = useNav();
  const b = k.events.find((e) => e.id === nav.params?.id) as Batch | undefined;
  const [part, setPart] = useState(false);
  const [use, setUse] = useState(60);
  const [disc, setDisc] = useState(false);
  const [thaw, setThaw] = useState(false);
  const [hist, setHist] = useState(false);
  if (!b) return (<Page><Header title="Batch" onBack={nav.pop} /><Empty text="This batch was removed." /></Page>);
  const left = remaining(b);
  const f = freshness(b);
  const state = b.data.state ?? (b.data.loc === 'freezer' ? 'frozen' : 'fresh');
  const log = (what: string, extra: any = {}) => k.updateEvent(b.id, { data: { ...b.data, ...extra, history: [...(b.data.history ?? []), { at: new Date().toISOString(), what, by: k.meId }] } });
  return (
    <Page>
      <Header title={b.data.label ?? 'Batch'} onBack={nav.pop} />
      <Card>
        <T bold size={18}>{state === 'thawing' ? 'In fridge · Thawing' : state === 'thawed' ? 'In fridge · Thawed' : b.data.loc === 'freezer' ? 'In freezer · Frozen' : 'In fridge'}</T>
        <T>{left} mL{b.data.movedAt ? ` · Moved at ${fmtClock(b.data.movedAt)}` : ` · Stored ${fmtWhen(b.data.storedAt ?? b.started_at)}`}</T>
        <T sub size={13}>{f.label}{f.until && state !== 'thawing' ? ` · until ${fmtWhen(new Date(f.until).toISOString())}` : ''}</T>
        {f.expired ? <T bold>Past the storage guidance — check before using.</T> : null}
      </Card>
      {state === 'frozen' && k.canLog ? <Btn label="Move to fridge to thaw" kind="soft" onPress={() => log('Moved to the fridge to thaw', { loc: 'fridge', state: 'thawing', movedAt: new Date().toISOString() })} /> : null}
      {state === 'thawing' || state === 'thawed' ? <ListRow title="Fully thawed at" sub={b.data.thawedAt ? fmtWhen(b.data.thawedAt) : 'Not confirmed'} onPress={k.canLog ? () => setThaw(true) : undefined} /> : null}
      {state === 'thawing' && k.canLog ? <Btn label="Confirm thaw time" onPress={() => setThaw(true)} /> : null}
      <T bold>Inventory</T>
      {k.canLog ? (
        <Row>
          <Btn small label="Use part" kind="soft" style={{ flex: 1 }} disabled={!left} onPress={() => { setUse(Math.min(60, left)); setPart(true); }} />
          <Btn small label="Use all" kind="soft" style={{ flex: 1 }} disabled={!left} onPress={() => log(`Used all ${left} mL`, { used: [...(b.data.used ?? []), { ml: left, at: new Date().toISOString(), by: k.meId }] })} />
          <Btn small label="Discard" kind="ghost" style={{ flex: 1 }} onPress={() => setDisc(true)} />
        </Row>
      ) : null}
      <T sub size={12}>Using or discarding stored milk doesn’t add to the baby’s intake. Log a feed separately (you can link this batch there).</T>
      <Btn label="Log a feed with this milk" kind="ghost" onPress={() => nav.push('bottle')} />
      <Link label="View transfer history" onPress={() => setHist(true)} />
      <Sheet visible={part} title="Use part" onClose={() => setPart(false)}>
        <MlInput label="Volume used" value={use} onChange={(v) => setUse(Math.min(v, left))} />
        <T center>Using {use} mL leaves {left - use} mL.</T>
        <Btn label="Confirm" disabled={!use} onPress={async () => { await log(`Used ${use} mL`, { used: [...(b.data.used ?? []), { ml: use, at: new Date().toISOString(), by: k.meId }] }); setPart(false); }} />
      </Sheet>
      <Confirm visible={disc} title={`Discard ${b.data.label ?? 'this batch'}?`} body={`${left} mL will be removed from the pantry. This never adds intake.`} yes="Discard" danger onNo={() => setDisc(false)} onYes={async () => { await log(`Discarded ${left} mL`, { discardedAt: new Date().toISOString() }); setDisc(false); nav.pop(); }} />
      <DateTimeSheet visible={thaw} value={b.data.thawedAt ? new Date(b.data.thawedAt) : new Date()} title="Fully thawed at" onClose={() => setThaw(false)} onPick={(d) => log(`Fully thawed at ${fmtClock(d.toISOString())}`, { state: 'thawed', thawedAt: d.toISOString() })} />
      <Sheet visible={hist} title="Transfer history" onClose={() => setHist(false)}>
        {(b.data.history ?? []).slice().reverse().map((h, i) => <ListRow key={i} title={h.what} sub={`${fmtWhen(h.at)} · ${memberName(k.members, h.by)}`} />)}
      </Sheet>
    </Page>
  );
}

/* ---------------- Sleep (Baby Sleep / Monitor / My Rest) ---------------- */
export function SleepScreen() {
  const nav = useNav();
  const k = useKobbi();
  const [tab, setTab] = useState<'baby' | 'monitor' | 'rest'>(nav.params?.tab ?? 'baby');
  return (
    <Page>
      <Header title={tab === 'baby' ? 'Sleep' : tab === 'monitor' ? 'Baby monitor' : 'My Rest'} onBack={nav.pop} />
      <Seg options={k.settings.monitorOn ? [['baby', 'Baby Sleep'], ['monitor', 'Monitor'], ['rest', 'My Rest']] : [['baby', 'Baby Sleep'], ['rest', 'My Rest']]} value={tab} onChange={setTab} />
      {tab === 'baby' ? <BabySleep /> : tab === 'monitor' ? <MonitorPanel /> : <RestPanel />}
    </Page>
  );
}

function BabySleep() {
  useTick(30_000);
  const k = useKobbi();
  const t = useTheme();
  const [view, setView] = useState<'day' | 'week' | 'trends'>('day');
  const [sheet, setSheet] = useState<null | 'start' | 'wake' | 'past'>(null);
  const [edit, setEdit] = useState<Ev | null>(null);
  const [weekOf, setWeekOf] = useState<Date | null>(null);
  const sleeps = useMemo(() => k.events.filter((e) => e.type === 'sleep'), [k.events]);
  const running = activeSleep(k.events);
  const today = new Date();
  const tot = dayTotals(k.events, today);
  const lastWoke = sleeps.find((e) => e.ended_at);
  const todays = sleeps.filter((e) => sleptOn(e, today));
  const weekStart = (d: Date) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  };
  const weekDays = (start: Date) => Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)).filter((d) => d <= new Date());
  const ws = weekOf ?? weekStart(today);
  const recorded = (d: Date) => {
    const { day, overlap } = eventsOn(k.events, d);
    return overlap.length > 0 || day.some(e => e.type === 'sleep' && sleptOn(e, d));
  };
  const weeks = view !== 'trends' ? [] : (() => {
    const out: { start: Date; avg: number; days: number }[] = [];
    for (let w = 0; w < 8; w++) {
      const s = weekStart(new Date(today.getFullYear(), today.getMonth(), today.getDate() - w * 7));
      const ds = weekDays(s).filter(recorded);
      if (!ds.length) continue;
      out.push({ start: s, days: ds.length, avg: ds.reduce((a, d) => a + dayTotals(k.events, d).sleepMs, 0) / ds.length });
    }
    return out;
  })();
  return (
    <>
      <Seg options={[['day', 'Day'], ['week', 'Week'], ['trends', 'Trends']]} value={view} onChange={(v) => { setView(v); if (v !== 'week') setWeekOf(null); }} />
      {view === 'day' ? (
        <>
          <Row>
            <Stat label="Total sleep" value={fmtMin(tot.sleepMs)} />
            <Stat label={running ? 'Asleep since' : 'Last woke'} value={running ? fmtClock(running.started_at) : lastWoke ? fmtClock(lastWoke.ended_at!) : '—'} />
          </Row>
          <T bold>Today’s sleep</T>
          {todays.length ? todays.map((e) => {
            const d = describe(e);
            return <ListRow key={e.id} icon={d.icon} title={d.title} sub={`${d.detail} · ${memberName(k.members, e.member_id)}`} onPress={k.canLog && e.ended_at ? () => setEdit(e) : running?.id === e.id && k.canLog ? () => setSheet('wake') : undefined} />;
          }) : <Empty text="No sleep recorded today." />}
          {k.canLog ? (
            <>
              <Btn label="Add past sleep" kind="ghost" onPress={() => setSheet('past')} />
              <Btn testID="sleep-start-log" label={running ? 'Wake up' : 'Start sleep'} onPress={() => setSheet(running ? 'wake' : 'start')} />
            </>
          ) : null}
        </>
      ) : view === 'week' ? (
        <>
          <T bold>{fmtDate(ws)} – {fmtDate(new Date(ws.getTime() + 6 * DAY))}</T>
          {weekDays(ws).map((d) => {
            const ms = dayTotals(k.events, d).sleepMs;
            const has = recorded(d);
            return (
              <View key={d.toDateString()} style={{ gap: 4 }}>
                <Row style={{ justifyContent: 'space-between' }}><T size={13}>{d.toLocaleDateString([], { weekday: 'short', day: 'numeric' })}</T><T size={13} sub>{has ? fmtMin(ms) : 'Not recorded'}</T></Row>
                <View style={{ height: 10, borderRadius: 5, backgroundColor: t.soft }}><View style={{ height: 10, borderRadius: 5, width: `${Math.min(100, (ms / (18 * 3600_000)) * 100)}%`, backgroundColor: t.accent }} /></View>
              </View>
            );
          })}
          <T sub size={12}>Averages count only days with records. No target or health judgement is inferred.</T>
        </>
      ) : (
        <>
          <T bold>Average time asleep</T>
          {weeks.length ? weeks.map((w) => (
            <ListRow key={w.start.toDateString()} title={`${w.start.toLocaleDateString([], { day: 'numeric', month: 'short' })}–${new Date(w.start.getTime() + 6 * DAY).toLocaleDateString([], { day: 'numeric', month: 'short' })}`} sub={`${fmtMin(w.avg)} · ${w.days} day${w.days > 1 ? 's' : ''} recorded`} onPress={() => { setWeekOf(w.start); setView('week'); }} />
          )) : <Empty text="Trends appear after a few days of sleep records." />}
          <T sub size={12}>Review missing days before comparing weeks.</T>
        </>
      )}
      <StartSleepSheet visible={sheet === 'start'} onClose={() => setSheet(null)} />
      <WakeSheet visible={sheet === 'wake'} onClose={() => setSheet(null)} />
      <PastSleepSheet visible={sheet === 'past'} onClose={() => setSheet(null)} />
      <PastSleepSheet visible={!!edit} edit={edit ?? undefined} onClose={() => setEdit(null)} />
    </>
  );
}
