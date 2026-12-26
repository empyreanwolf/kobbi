import type { Ev } from './types';

// Compare local calendar dates without assuming every day lasts 24 hours.
const serial = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
export const calendarDays = (a: Date, b: Date) => Math.max(0, serial(b) - serial(a));

export function ageParts(birth: string, at = new Date()) {
  const b = new Date(birth + 'T00:00:00');
  const anniversary = (m: number) => {
    const last = new Date(b.getFullYear(), b.getMonth() + m + 1, 0);
    last.setDate(Math.min(last.getDate(), b.getDate()));
    return last;
  };
  let months = (at.getFullYear() - b.getFullYear()) * 12 + at.getMonth() - b.getMonth();
  if (at < anniversary(months)) months--;
  months = Math.max(0, months);
  return { months, days: calendarDays(anniversary(months), at) };
}

export function sleepWindow(e: Ev, start: number, end: number, now = Date.now()) {
  if (e.type !== 'sleep') return null;
  const a = Math.max(start, Date.parse(e.started_at));
  const b = Math.min(end, now, e.ended_at ? Date.parse(e.ended_at) : now);
  return b > a ? [a, b] as const : null;
}

export function sleptOn(e: Ev, d: Date) {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return !!sleepWindow(e, +start, +end) ||
    (!e.ended_at && new Date(e.started_at).toDateString() === d.toDateString());
}

// Merge overlapping caregiver logs without changing the original records.
export function sleepTotal(events: Ev[], start: number, end: number, now = Date.now()) {
  const spans = events.map(e => sleepWindow(e, start, end, now)).filter(s => s !== null).sort((a,b) => a[0]-b[0]);
  let through = start, total = 0;
  for (const [a,b] of spans) {
    total += Math.max(0, b - Math.max(through, a));
    through = Math.max(through, b);
  }
  return total;
}
export const diaperHas = (e: Ev, kind: 'wet' | 'dirty') =>
  e.type === 'diaper' && (e.subtype === kind || e.subtype === 'both');
