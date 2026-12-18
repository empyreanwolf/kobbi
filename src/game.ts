import { Ev, Member } from './types';

const day = (iso: string) => new Date(iso).toDateString();
const today = () => new Date().toDateString();

export interface Quest { key: string; icon: string; title: string; scope: 'Personal' | 'Family' }

export const QUEST_POOL: Quest[] = [
  { key: 'water', icon: '💧', title: 'Drink a glass of water', scope: 'Personal' },
  { key: 'break', icon: '🧘', title: 'Take a short break', scope: 'Personal' },
  { key: 'thank', icon: '💌', title: 'Thank a caregiver', scope: 'Family' },
  { key: 'outside', icon: '🌳', title: 'Step outside for 5 minutes', scope: 'Personal' },
  { key: 'cuddle', icon: '🫶', title: 'Skin-to-skin cuddle', scope: 'Family' },
  { key: 'song', icon: '🎵', title: 'Sing or read to baby', scope: 'Family' },
  { key: 'plan', icon: '🗓️', title: "Plan tonight's handover together", scope: 'Family' },
  { key: 'snack', icon: '🍎', title: 'Eat a proper snack', scope: 'Personal' },
];

/** 3 little tasks per day, rotated by date. One is enough; skipping never loses progress. */
export function todaysQuests(d = new Date()): Quest[] {
  const seed = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
  const out: Quest[] = [];
  for (let i = 0; out.length < 3; i++) {
    const q = QUEST_POOL[(seed * 7 + i * 3) % QUEST_POOL.length];
    if (!out.includes(q)) out.push(q);
  }
  return out;
}

export const questDone = (evs: Ev[], key: string, meId: string | null) =>
  evs.find((e) => e.type === 'quest' && e.subtype === key && e.member_id === meId && day(e.started_at) === today());

export interface BrickLine { at: string; n: number; why: string; member_id: string | null }

/** Building bricks: every completed feed = 1 brick whatever the milk type or amount (no supply ranking),
 *  each little task = +2 (max 3 a day per person). Decorations spend bricks; lifetime earnings never drop. */
export function brickLedger(evs: Ev[]) {
  const lines: BrickLine[] = [];
  const perDay = new Map<string, number>();
  let spent = 0;
  for (const e of evs) {
    if (e.type === 'feed') lines.push({ at: e.started_at, n: 1, why: 'Feed', member_id: e.member_id });
    else if (e.type === 'quest' && e.subtype?.startsWith('decor:')) spent += e.data?.cost ?? 0;
    else if (e.type === 'quest') {
      const k = `${e.member_id}|${day(e.started_at)}`;
      const c = perDay.get(k) ?? 0;
      if (c < 3) {
        perDay.set(k, c + 1);
        lines.push({ at: e.started_at, n: 2, why: QUEST_POOL.find((q) => q.key === e.subtype)?.title ?? 'Little task', member_id: e.member_id });
      }
    }
  }
  const earned = lines.reduce((a, l) => a + l.n, 0);
  return { earned, spent, available: Math.max(0, earned - spent), lines };
}
export const bricks = (evs: Ev[], _m?: Member[]) => brickLedger(evs).earned;

export interface Decor { key: string; icon: string; name: string; cost: number }
export const DECOR: Decor[] = [
  { key: 'teddy', icon: '🧸', name: 'Teddy bear', cost: 15 },
  { key: 'planter', icon: '🪴', name: 'Planter', cost: 20 },
  { key: 'rug', icon: '🟫', name: 'Soft rug', cost: 25 },
  { key: 'mobile', icon: '🎐', name: 'Cot mobile', cost: 30 },
  { key: 'lamp', icon: '🏮', name: 'Night lamp', cost: 35 },
  { key: 'bookshelf', icon: '📚', name: 'Bookshelf', cost: 40 },
  { key: 'frame', icon: '🖼️', name: 'Family portrait', cost: 50 },
  { key: 'garden', icon: '🌷', name: 'Window garden', cost: 60 },
  { key: 'rainbow', icon: '🌈', name: 'Rainbow wall', cost: 90 },
];
export const placedDecor = (evs: Ev[]) => new Set(evs.filter((e) => e.type === 'quest' && e.subtype?.startsWith('decor:')).map((e) => e.subtype!.slice(6)));

/** Weekly blooms: 5 of 7 care days blooms a flower (no broken streaks). O(events + weeks). */
export function blooms(evs: Ev[], birth: string) {
  const careDays = new Set<number>();
  const start = new Date(birth + 'T00:00:00').getTime();
  for (const e of evs) {
    if (e.type !== 'feed' && e.type !== 'diaper' && e.type !== 'sleep' && e.type !== 'supplement') continue;
    const d = new Date(e.started_at);
    careDays.add(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
  }
  const now = Date.now();
  let total = 0;
  let thisWeek = 0;
  for (let w = start; w <= now; w += 7 * 86400000) {
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(w + i * 86400000 + 12 * 3600000); // midday avoids DST edge cases
      if (d.getTime() > now + 12 * 3600000) break;
      if (careDays.has(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime())) n++;
    }
    if (n >= 5) total++;
    if (now - w < 7 * 86400000) thisWeek = n;
  }
  return { total, thisWeek };
}

export interface Badge { key: string; icon: string; name: string; desc: string; earned: boolean }

export function badges(evs: Ev[], meId: string | null): Badge[] {
  const daysWith = (f: (e: Ev) => boolean) => new Set(evs.filter(f).map((e) => day(e.started_at))).size;
  const loggersByDay = new Map<string, Set<string>>();
  evs.forEach((e) => {
    const d = day(e.started_at);
    if (!loggersByDay.has(d)) loggersByDay.set(d, new Set());
    if (e.member_id) loggersByDay.get(d)!.add(e.member_id);
  });
  const dream = [...loggersByDay.values()].some((s) => s.size >= 2);
  const midnight = evs.some((e) => e.type === 'feed' && e.member_id === meId && new Date(e.started_at).getHours() < 4);
  const feeds = evs.filter((e) => e.type === 'feed').length;
  return [
    { key: 'first', icon: '🍼', name: 'First Feed', desc: 'Logged the very first feed', earned: feeds >= 1 },
    { key: 'hydrated', icon: '💧', name: 'Hydrated Hero', desc: 'Logged water on 7 days', earned: daysWith((e) => e.subtype === 'Water') >= 7 },
    { key: 'dream', icon: '🤝', name: 'Dream Team', desc: 'Two caregivers logged on the same day', earned: dream },
    { key: 'midnight', icon: '🌙', name: 'Midnight Warrior', desc: 'Did a feed between midnight and 4 AM', earned: midnight },
    { key: 'sunshine', icon: '☀️', name: 'Sunshine Crew', desc: "Baby's drops on 7 days", earned: daysWith((e) => e.subtype === 'Vitamin D drops') >= 7 },
    { key: 'baton', icon: '🏃', name: 'Baton Pros', desc: 'Passed the baton 10 times', earned: evs.filter((e) => e.type === 'duty').length >= 10 },
    { key: 'f100', icon: '💯', name: 'First 100 Feeds', desc: '100 feeds logged', earned: feeds >= 100 },
    { key: 'f500', icon: '🏆', name: '500 Feeds', desc: '500 feeds logged', earned: feeds >= 500 },
  ];
}

/** "As heavy as…" from the latest logged weight (kg). */
export function weightLine(kg: number) {
  const items: [number, string][] = [
    [9, 'a big watermelon 🍉'], [6.5, 'a pumpkin 🎃'], [4.5, 'a bowling ball 🎳'], [3.5, 'a honeydew melon 🍈'],
    [2.5, 'a bag of rice 🍚'], [1.5, 'a pineapple 🍍'], [0, 'a coconut 🥥'],
  ];
  return `${kg} kg — as heavy as ${items.find(([w]) => kg >= w)![1]}`;
}

/** Cumulative milk since birth, with cozy comparisons. */
export function milkJourney(evs: Ev[]) {
  const by = { formula: 0, ebm: 0, combo: 0, nursing: 0 };
  evs.forEach((e) => {
    if (e.type === 'feed' && e.ml && e.subtype && e.subtype in by) by[e.subtype as keyof typeof by] += e.ml;
  });
  const total = by.formula + by.ebm + by.combo + by.nursing;
  const bathtubs = total / 30000; // ~30 L baby bath
  const kg = total / 1000;
  const fruit = kg >= 9 ? 'a watermelon 🍉' : kg >= 3 ? 'a pineapple 🍍' : kg >= 1 ? 'a coconut 🥥' : kg >= 0.2 ? 'an apple 🍎' : 'a strawberry 🍓';
  return { by, total, line: bathtubs >= 1 ? `enough milk to fill ${bathtubs.toFixed(1)} baby bathtubs! 🛁` : `as much milk as ${fruit} weighs` };
}
