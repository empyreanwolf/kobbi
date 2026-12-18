import { Ev, Family } from './types';
const Hh = 3600_000;

const H = 3600_000;
const M = 60_000;

export const ageDays = (birth: string, now = Date.now()) =>
  Math.max(0, Math.floor((now - new Date(birth + 'T00:00:00').getTime()) / 86_400_000));

/** Base feed interval by age (hours). */
function feedIntervalH(days: number) {
  if (days < 30) return 2.5;
  if (days < 90) return 3;
  if (days < 180) return 3.5;
  return 4;
}

/** Typical single bottle volume by age (ml) – used to shorten the window after a small feed. */
function expectedMl(days: number) {
  if (days < 7) return 45;
  if (days < 30) return 80;
  if (days < 90) return 120;
  if (days < 180) return 150;
  return 180;
}

/** Wake window [min, max] in minutes by age. */
export function wakeWindow(days: number): [number, number] {
  if (days < 30) return [45, 60];
  if (days < 60) return [60, 90];
  if (days < 120) return [75, 120];
  if (days < 210) return [120, 180];
  return [150, 240];
}

export interface Prediction {
  key: 'feed' | 'nap' | 'pump';
  at: number; // ms epoch
  title: string;
  body: string;
  suppressed?: string; // reason it won't notify
}

const last = (evs: Ev[], type: Ev['type']) => evs.find((e) => e.type === type); // evs sorted desc

export function activeSleep(evs: Ev[]) {
  const s = last(evs, 'sleep');
  return s && !s.ended_at ? s : undefined;
}

export function predict(evs: Ev[], birth: string, babyName: string, wakeToFeed: boolean, now = Date.now()): Prediction[] {
  const days = ageDays(birth, now);
  const out: Prediction[] = [];
  const sleeping = activeSleep(evs);

  // Feed: from last feed start, shortened if last bottle was small
  const lf = last(evs, 'feed');
  if (lf) {
    let interval = feedIntervalH(days) * H;
    if (lf.ml && lf.subtype !== 'nursing' && lf.ml < expectedMl(days) * 0.7) interval *= 0.8;
    const at = new Date(lf.started_at).getTime() + interval;
    const p: Prediction = { key: 'feed', at, title: `${babyName} may be hungry soon 🍼`, body: 'Next feed window is opening.' };
    if (sleeping && !(wakeToFeed && days < 30)) p.suppressed = 'baby is napping';
    out.push(p);
  }

  // Nap sweet spot: from end of last sleep
  const ls = evs.find((e) => e.type === 'sleep' && e.ended_at);
  if (!sleeping && ls?.ended_at) {
    const [lo] = wakeWindow(days);
    const at = new Date(ls.ended_at).getTime() + (lo - 10) * M; // nudge 10 min before window
    out.push({ key: 'nap', at, title: 'Nap sweet-spot coming 🌙', body: `Start wind-down — ${babyName}'s wake window is ~${lo} min.` });
  }

  // Pump: 3h after last pump (only if family pumps)
  const lp = last(evs, 'pump');
  if (lp) {
    // newborn weeks: closer sessions; a smaller-than-usual output shortens the gap a little
    let gap = (days < 42 ? 2.5 : 3) * H;
    const recent = evs.filter((e) => e.type === 'pump' && e.ml).slice(1, 6);
    const avg = recent.length ? recent.reduce((a, e) => a + (e.ml ?? 0), 0) / recent.length : 0;
    if (avg && lp.ml && lp.ml < avg * 0.7) gap *= 0.85;
    out.push({ key: 'pump', at: new Date(lp.started_at).getTime() + gap, title: 'Pump reminder 💧', body: `About ${(gap / H).toFixed(1).replace('.0', '')} hours since the last session — time to pump to keep comfortable.` });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function fmtRel(ms: number, now = Date.now()) {
  const d = Math.round((ms - now) / M);
  const a = Math.abs(d);
  if (a < 1) return 'just now';
  const s = a < 60 ? `${a}m` : `${Math.floor(a / 60)}h ${a % 60}m`;
  return d >= 0 ? `in ${s}` : `${s} ago`;
}

export function fmtTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function fmtDur(ms: number) {
  const m = Math.max(0, Math.round(ms / M));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export const isNight = (d = new Date()) => d.getHours() >= 21 || d.getHours() < 6;

/* ---------------- reminders shown on Home (and scheduled by notify.ts) ---------------- */
export function nextFeedAt(f: Family, evs: Ev[], wakeToFeed: boolean): { at: number | null; off: boolean; manual: boolean } {
  const rule = f.prefs?.feed ?? {};
  if (rule.off) return { at: null, off: true, manual: false };
  const lastFeed = evs.find((e) => e.type === 'feed');
  if (rule.snoozeUntil && new Date(rule.snoozeUntil).getTime() > Date.now()) return { at: new Date(rule.snoozeUntil).getTime(), off: false, manual: true };
  // a manual time stays until a feed is saved after it was set (early log cancels it)
  if (rule.at && new Date(rule.at).getTime() > Date.now() - 30 * 60_000 && (!lastFeed || rule.earlyCancel === false || new Date(lastFeed.started_at).getTime() < new Date((rule as any).setAt ?? 0).getTime()))
    return { at: new Date(rule.at).getTime(), off: false, manual: true };
  const p = predict(evs, f.baby_birth, f.baby_name, wakeToFeed).find((x) => x.key === 'feed');
  return { at: p?.at ?? null, off: false, manual: false };
}
export function nextDiaperAt(f: Family, evs: Ev[]): { at: number | null; off: boolean } {
  const rule = f.prefs?.diaper ?? {};
  if (rule.off) return { at: null, off: true };
  if (rule.snoozeUntil && new Date(rule.snoozeUntil).getTime() > Date.now()) return { at: new Date(rule.snoozeUntil).getTime(), off: false };
  const last = evs.find((e) => e.type === 'diaper');
  if (!last) return { at: null, off: false };
  return { at: new Date(last.started_at).getTime() + (rule.everyH ?? 3) * Hh, off: false };
}

