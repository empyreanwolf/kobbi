import { ageParts, sleepTotal } from './calendar';
import { AvatarCfg, Ev, Member } from './types';
import { defaultAvatar } from './avatar';

export const H = 3600_000;
export const DAY = 86_400_000;
export const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
export const onDay = (iso: string, d: Date) => new Date(iso).toDateString() === d.toDateString();
export const avatarOf = (m: Member, i = 0): AvatarCfg => m.avatar ?? { ...defaultAvatar(i), outfitColor: m.color ?? defaultAvatar(i).outfitColor };
export const memberName = (members: Member[], id: string | null | undefined) => members.find((m) => m.id === id)?.label ?? 'Someone';

export function babyAge(birth: string, at = new Date()) {
  const { months, days } = ageParts(birth, at);
  if (months <= 0) {
    const d = days;
    return d < 14 ? `${d} day${d === 1 ? '' : 's'}` : `${Math.floor(d / 7)} weeks, ${d % 7} day${d % 7 === 1 ? '' : 's'}`;
  }
  return `${months} month${months === 1 ? '' : 's'}, ${days} day${days === 1 ? '' : 's'}`;
}

export const fmtClock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
export function fmtMin(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
}
export const fmtSec = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const durMs = (e: Ev) => (e.ended_at ? new Date(e.ended_at).getTime() : Date.now()) - new Date(e.started_at).getTime();

export const MILK: Record<string, string> = { ebm: 'Breast milk', formula: 'Formula', combo: 'Combo', nursing: 'Nursing' };
export const DIAPER: Record<string, string> = { wet: 'Wet', dirty: 'Dirty', both: 'Mixed', dry: 'Dry' };

/** One line for any record, used by Care Log, History and Notifications. */
export function describe(e: Ev): { icon: string; title: string; detail: string; kind: 'feed' | 'sleep' | 'diaper' | 'other' } {
  switch (e.type) {
    case 'feed':
      if (e.subtype === 'nursing') {
        const l = e.data?.left_s ?? 0, r = e.data?.right_s ?? 0;
        const total = l + r || (e.ended_at ? durMs(e) / 1000 : 0);
        return { icon: '🤱', title: `Nursing · ${Math.round(total / 60)} min`, detail: l || r ? `L ${Math.round(l / 60)} · R ${Math.round(r / 60)} min` : '', kind: 'feed' };
      }
      return {
        icon: '🍼',
        title: `${MILK[e.subtype ?? ''] ?? 'Bottle'} · ${e.ml ?? 0} mL`,
        detail: e.subtype === 'combo' && (e.data?.breast_ml || e.data?.formula_ml) ? `${e.data?.breast_ml ?? '?'} mL breast milk + ${e.data?.formula_ml ?? '?'} mL formula` : '',
        kind: 'feed',
      };
    case 'sleep': {
      const nap = (e.data?.kind ?? 'nap') === 'nap';
      return { icon: '🌙', title: e.ended_at ? `${nap ? 'Nap' : 'Night sleep'} · ${fmtMin(durMs(e))}` : `${nap ? 'Nap' : 'Sleep'} in progress`, detail: e.ended_at ? `${fmtClock(e.started_at)}–${fmtClock(e.ended_at)}` : `since ${fmtClock(e.started_at)}`, kind: 'sleep' };
    }
    case 'diaper': {
      const bits = [e.data?.urine, e.data?.stoolColor, e.data?.texture].filter(Boolean);
      return { icon: '🧷', title: `Diaper · ${DIAPER[e.subtype ?? ''] ?? e.subtype}`, detail: bits.join(' · '), kind: 'diaper' };
    }
    case 'pump':
      return { icon: '💧', title: `Pump · ${e.ml ?? 0} mL`, detail: e.data?.left_ml || e.data?.right_ml ? `L ${e.data?.left_ml ?? '—'} + R ${e.data?.right_ml ?? '—'} mL` : '', kind: 'other' };
    case 'supplement':
      return { icon: '💊', title: `${e.subtype} · Logged`, detail: e.data?.amount ?? '', kind: 'other' };
    case 'temp':
      return { icon: '🌡️', title: `Temperature · ${e.data?.c} °C`, detail: e.data?.method ?? '', kind: 'other' };
    case 'solid':
      return { icon: '🥣', title: `Solids · ${e.subtype ?? 'Meal'}`, detail: [e.data?.amount, e.note].filter(Boolean).join(' · '), kind: 'other' };
    case 'note':
      return { icon: '📝', title: 'Note', detail: e.note ?? '', kind: 'other' };
    case 'growth': {
      const d = e.data ?? {};
      return { icon: '📏', title: d.weight ? `Weight · ${d.weight} kg` : d.length ? `Length · ${d.length} cm` : d.head ? `Head · ${d.head} cm` : 'Measurement', detail: e.note ?? '', kind: 'other' };
    }
    case 'milestone':
      return { icon: '⭐', title: e.subtype ?? 'Milestone', detail: e.note ?? '', kind: 'other' };
    case 'stash':
      return { icon: '🧊', title: `Stored milk · ${e.ml ?? '—'} mL`, detail: e.data?.loc === 'freezer' ? 'Freezer' : 'Fridge', kind: 'other' };
    case 'duty':
      return { icon: '🤝', title: 'Took over duty', detail: '', kind: 'other' };
    case 'photo':
      return { icon: '📸', title: e.data?.studio === 'poster' ? 'First-year poster' : e.data?.studio ? 'Studio portrait' : 'Photo', detail: e.note ?? '', kind: 'other' };
    default:
      return { icon: '•', title: e.type, detail: '', kind: 'other' };
  }
}

/** Records that belong in the shared care history (not duty/quest/mood/photo bookkeeping). */
export const CARE_TYPES = new Set(['feed', 'pump', 'sleep', 'diaper', 'supplement', 'temp', 'solid', 'note', 'growth', 'milestone']);

// The store replaces the events array on each change. Index it once for calendar,
// daily totals, reports and trends. Keep ongoing and overnight sessions separate.
type DayIndex = { zone: string; days: Map<string, Ev[]>; crossing: Ev[] };
const indexes = new WeakMap<Ev[], DayIndex>();
export function eventsOn(evs: Ev[], date: Date) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let index = indexes.get(evs);
  if (!index || index.zone !== zone) {
    index = { zone, days: new Map(), crossing: [] };
    for (const e of evs) {
      const key = new Date(e.started_at).toDateString();
      let bucket = index.days.get(key);
      if (!bucket) index.days.set(key, bucket = []);
      bucket.push(e);
      if (e.type === 'sleep' && (!e.ended_at || new Date(e.ended_at).toDateString() !== key)) index.crossing.push(e);
    }
    indexes.set(evs, index);
  }
  const key = date.toDateString();
  const day = index.days.get(key) ?? [];
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const overlap = index.crossing.filter(e => Date.parse(e.started_at) < start && (!e.ended_at || Date.parse(e.ended_at) > start));
  return { day, overlap };
}

export function dayTotals(evs: Ev[], d: Date) {
  const { day, overlap } = eventsOn(evs, d);
  const bottle = day.filter((e) => e.type === 'feed' && e.subtype !== 'nursing').reduce((a, e) => a + (e.ml ?? 0), 0);
  const nursingMeasured = day.filter((e) => e.type === 'feed' && e.subtype === 'nursing').reduce((a, e) => a + (e.data?.measured_ml ?? 0), 0);
  const pumped = day.filter((e) => e.type === 'pump').reduce((a, e) => a + (e.ml ?? 0), 0);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const sleepMs = sleepTotal(overlap.length ? day.concat(overlap) : day, start, end);
  return {
    records: day.slice(),
    bottle,
    nursingMeasured,
    pumped,
    feeds: day.filter((e) => e.type === 'feed').length,
    nursing: day.filter((e) => e.type === 'feed' && e.subtype === 'nursing').length,
    diapers: day.filter((e) => e.type === 'diaper' && e.subtype !== 'dry').length,
    sleepMs,
  };
}

/* ---------------- Milk stash ---------------- */
export interface Batch extends Ev {
  data: {
    loc: 'fridge' | 'freezer';
    state?: 'fresh' | 'frozen' | 'thawing' | 'thawed';
    label?: string;
    storedAt?: string;
    movedAt?: string;
    thawedAt?: string | null;
    used?: { ml: number; at: string; by: string | null; feedId?: string }[];
    discardedAt?: string | null;
    pumpId?: string | null;
    history?: { at: string; what: string; by?: string | null }[];
    bags?: number; // legacy
    usedAt?: string; // legacy
  };
}
export const remaining = (b: Batch) => Math.max(0, (b.ml ?? 0) - (b.data.used ?? []).reduce((a, u) => a + u.ml, 0));
export const activeBatches = (evs: Ev[]) =>
  (evs.filter((e) => e.type === 'stash' && !e.data?.discardedAt && !e.data?.usedAt) as Batch[]).filter((b) => remaining(b) > 0 || !b.ml);

/** Freshness by US CDC guidance for healthy full-term babies (parents should follow their own clinician's advice). */
export function freshness(b: Batch): { until: number | null; label: string; expired: boolean } {
  const stored = new Date(b.data.storedAt ?? b.started_at).getTime();
  const state = b.data.state ?? (b.data.loc === 'freezer' ? 'frozen' : 'fresh');
  let until: number | null = null;
  let label = '';
  if (state === 'thawing') label = 'Thawing · confirm the time it is fully thawed';
  else if (state === 'thawed' && b.data.thawedAt) {
    until = new Date(b.data.thawedAt).getTime() + 24 * H;
    label = 'Thawed · use within 24 h, do not refreeze';
  } else if (state === 'frozen') {
    until = stored + 182 * DAY;
    label = 'Frozen · best within 6 months';
  } else {
    until = stored + 4 * DAY;
    label = 'Fridge · use within 4 days';
  }
  return { until, label, expired: until !== null && Date.now() > until };
}
export const STORAGE_SOURCE = 'US CDC — Breast Milk Storage and Preparation';
