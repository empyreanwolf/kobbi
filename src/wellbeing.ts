import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { Ev } from './types';
import { diaperHas } from './calendar';
import { ageDays } from './reminders';

/* ---------- Parent sleep inference (no wearable) ----------
 * We record when this phone opens Kobbi / goes to background. Overnight (9 PM – 9 AM)
 * gaps of 45+ min with no app use and no logs by this parent count as sleep.
 * The parent always confirms or adjusts — it's an estimate, not a measurement. */
const ACT_KEY = 'kobbi:activity:v1';

export async function recordActivity() {
  const raw = await AsyncStorage.getItem(ACT_KEY);
  const now = Date.now();
  const list: number[] = (raw ? JSON.parse(raw) : []).filter((t: number) => now - t < 48 * 3600_000);
  list.push(now);
  await AsyncStorage.setItem(ACT_KEY, JSON.stringify(list.slice(-400)));
}

export function startActivityTracking() {
  recordActivity();
  const sub = AppState.addEventListener('change', () => recordActivity());
  const t = setInterval(() => AppState.currentState === 'active' && recordActivity(), 5 * 60_000);
  return () => {
    sub.remove();
    clearInterval(t);
  };
}

/** Estimated hours of (broken) sleep last night, or null if we can't tell. */
export async function estimateLastNight(myEvents: Ev[]): Promise<number | null> {
  const raw = await AsyncStorage.getItem(ACT_KEY);
  const acts: number[] = raw ? JSON.parse(raw) : [];
  const now = new Date();
  const start = new Date(now);
  start.setHours(21, 0, 0, 0);
  if (now.getHours() < 21) start.setDate(start.getDate() - 1);
  const end = new Date(Math.min(now.getTime(), start.getTime() + 12 * 3600_000));
  const pts = [
    ...acts,
    ...myEvents.map((e) => new Date(e.started_at).getTime()),
  ].filter((t) => t >= start.getTime() && t <= end.getTime()).sort((a, b) => a - b);
  if (pts.length < 2 && acts.filter((t) => t < start.getTime()).length === 0) return null;
  const seq = [start.getTime(), ...pts, end.getTime()];
  let sleep = 0;
  for (let i = 1; i < seq.length; i++) {
    const gap = seq[i] - seq[i - 1];
    if (gap >= 45 * 60_000) sleep += gap - 10 * 60_000; // minus ~10 min to fall asleep
  }
  return Math.round((sleep / 3600_000) * 2) / 2;
}

/* ---------- Mood weather & affirmations ---------- */
export const MOODS = [
  { key: 'sunny', icon: '☀️', label: 'Sunny' },
  { key: 'cloudy', icon: '⛅', label: 'Cloudy' },
  { key: 'rainy', icon: '🌧️', label: 'Rainy' },
  { key: 'stormy', icon: '⛈️', label: 'Stormy' },
];

export function affirmation(sleepH: number | null, mood?: string) {
  const tired = [
    "Broken sleep is real tiredness. Doing the basics today is more than enough.",
    "You showed up all night. Let today be gentle — rest when the baby rests if you can.",
    "Tired doesn't mean failing. It means you're caring for someone tiny around the clock.",
  ];
  const low = [
    "Hard days don't erase how much you're giving. It's okay to ask for help today.",
    "You don't have to feel okay to be a good parent. Reach out to someone you trust.",
  ];
  const good = [
    "Look at you two (or three!) — a real team. Small wins count.",
    "You know your baby better every day. Trust that.",
    "Coffee, cuddles, one feed at a time. You've got this.",
  ];
  const pick = (a: string[]) => a[new Date().getDate() % a.length];
  if (mood === 'rainy' || mood === 'stormy') return pick(low);
  if (sleepH !== null && sleepH < 5) return pick(tired);
  return pick(good);
}

/** 3+ consecutive low-mood days for this parent. */
export function lowStreak(evs: Ev[], meId: string | null) {
  const moods = evs.filter((e) => e.type === 'mood' && e.member_id === meId);
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(Date.now() - i * 86400000).toDateString();
    const m = moods.find((e) => new Date(e.started_at).toDateString() === d);
    if (!m) { if (i === 0) continue; break; }
    if (m.subtype === 'rainy' || m.subtype === 'stormy') n++;
    else break;
  }
  return n;
}

/* ---------- Contextual tips (general info, to be reviewed by a pediatrician before launch) ---------- */
export interface Tip { key: string; icon: string; title: string; body: string }

export function contextualTips(evs: Ev[], birth: string, now = new Date()): Tip[] {
  const out: Tip[] = [];
  const days = ageDays(birth, now.getTime());
  const feeds3h = evs.filter((e) => e.type === 'feed' && now.getTime() - new Date(e.started_at).getTime() < 3 * 3600_000).length;
  if (feeds3h >= 4)
    out.push({ key: 'cluster', icon: '🔁', title: 'Looks like cluster feeding', body: 'Lots of feeds close together is common, especially in the evening and during growth spurts. Get comfy, keep water and a snack nearby, and tag-team with your partner if you can.' });
  const h = now.getHours();
  if (h >= 17 && h <= 23 && days >= 14 && days <= 120)
    out.push({ key: 'witching', icon: '🌆', title: 'Evening fussiness ("witching hour")', body: 'Many babies are fussier in the evening. Try dim lights, gentle rocking, white noise, a warm bath or babywearing. Take turns so each of you gets a breather.' });
  const lastMilk = evs.find((e) => (e.type === 'pump') || (e.type === 'feed' && e.subtype === 'nursing'));
  // only for families who are actively pumping (a pump logged in the last 3 days)
  const pumps = evs.some((e) => e.type === 'pump' && now.getTime() - new Date(e.started_at).getTime() < 3 * 86400000);
  if (pumps && lastMilk && now.getTime() - new Date(lastMilk.started_at).getTime() > 4 * 3600_000)
    out.push({ key: 'engorge', icon: '🤍', title: 'Feeling full or sore?', body: 'If it has been a while since you last pumped or nursed, emptying regularly can ease fullness. Warmth before and a cool compress after may help. See a lactation consultant or doctor for a painful lump, redness or fever.' });
  const dirty24 = evs.filter((e) => diaperHas(e, 'dirty') && now.getTime() - new Date(e.started_at).getTime() < 24 * 3600_000).length;
  const anyDiapers = evs.some((e) => e.type === 'diaper' && now.getTime() - new Date(e.started_at).getTime() < 48 * 3600_000);
  if (days < 42 && anyDiapers && dirty24 === 0)
    out.push({ key: 'tummy', icon: '🧷', title: 'No dirty diaper logged today', body: "Poop patterns vary a lot between babies. Gentle tummy massage and bicycle legs can help with gas. If you're unsure — or baby seems unwell, is feeding poorly or has fewer wet diapers — check with your doctor." });
  if ((h >= 23 || h < 5) && evs[0]?.type === 'feed')
    out.push({ key: 'night', icon: '🏮', title: 'Night shift tip', body: 'Keep lights low and voices quiet so baby learns night from day. Try the 3 AM Amber theme (🌙 on the nursery) to protect your night vision.' });
  return out;
}

/* ---------- Breastmilk storage cheat sheet (based on US CDC guidance for healthy full-term babies) ---------- */
export const STORAGE_SHEET = [
  ['Freshly expressed — room temp (≤25 °C / 77 °F)', 'Up to 4 hours'],
  ['Fridge (4 °C / 40 °F)', 'Up to 4 days'],
  ['Freezer (−18 °C / 0 °F)', 'Best within 6 months, up to 12 months'],
  ['Thawed — room temp', '1–2 hours'],
  ['Thawed — fridge', 'Up to 24 hours. Do not refreeze'],
  ['Leftover from a feeding', 'Use within 2 hours after baby finishes'],
];
