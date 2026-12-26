import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sb, uuid, useKobbi } from './store';

/* Private, per-person records (mood, journal, routine, my supplements, rest).
 * Stored in the `personal` table, readable only by the signed-in person (row-level security).
 * Family admins, partners and the on-duty caregiver can never read these. */

export interface PRow { id: string; kind: string; day: string | null; data: any; created_at: string; updated_at?: string }
type Kind = 'mood' | 'routine' | 'supp' | 'rest' | 'saved';

const cache: Record<string, PRow[] | undefined> = {};
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const LKEY = 'kobbi:personal:v1';

export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let loadedFor: string | null | undefined; // account the cache belongs to
const touched = new Map<string, number>(); // ids changed on this phone, ms
const loading: Record<string, Promise<void> | undefined> = {};

function loadKind(kind: Kind) {
  const key = loadedFor + ':' + kind;
  return (loading[key] ??= fetchKind(kind).finally(() => {
    delete loading[key];
  }));
}

async function fetchKind(kind: Kind) {
  const owner = loadedFor;
  const started = Date.now();
  if (sb) {
    const r = await sb.from('personal').select('*').eq('kind', kind).order('created_at', { ascending: false }).limit(400);
    if (owner !== loadedFor || r.error) return;
    const server = (r.data ?? []) as PRow[];
    // a change made while this request was in flight must not be overwritten by the older answer
    const fresh = (id: string) => (touched.get(id) ?? 0) >= started - 2000;
    const local = cache[kind] ?? [];
    const merged = server.filter((x) => !(fresh(x.id) && !local.some((l) => l.id === x.id))).map((x) => (fresh(x.id) ? local.find((l) => l.id === x.id) ?? x : x));
    const extra = local.filter((l) => fresh(l.id) && !server.some((x) => x.id === l.id));
    cache[kind] = [...extra, ...merged];
  } else {
    const all: PRow[] = JSON.parse((await AsyncStorage.getItem(LKEY)) || '[]');
    if (owner !== loadedFor) return;
    cache[kind] = all.filter((x) => x.kind === kind);
  }
  emit();
}

async function saveLocal() {
  const stored: PRow[] = JSON.parse((await AsyncStorage.getItem(LKEY)) || '[]');
  const all = [...stored.filter(x => !cache[x.kind]), ...Object.values(cache).flatMap(x => x ?? [])];
  await AsyncStorage.setItem(LKEY, JSON.stringify(all));
}

export function usePersonal(kind: Kind) {
  const { user, fail } = useKobbi();
  const owner = user?.id ?? null;
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  useEffect(() => {
    const uid = user?.id ?? null;
    if (loadedFor !== uid) {
      // a different account on this phone: forget the previous person's private data
      loadedFor = uid;
      for (const key of Object.keys(cache)) delete cache[key];
      touched.clear();
    }
    if (!cache[kind]) loadKind(kind);
  }, [user?.id, kind]);
  const rows = loadedFor === owner ? cache[kind] ?? [] : [];

  async function upsert(data: any, day: string | null = null, id?: string): Promise<PRow | null> {
    if (loadedFor !== owner) return null;
    const rows = cache[kind] ?? [];
    const existing = id ? rows.find((r) => r.id === id) : day ? rows.find((r) => r.day === day) : undefined;
    if (id && !existing) return null;
    const now = new Date().toISOString();
    if (existing) touched.set(existing.id, Date.now());
    if (existing) {
      const row = { ...existing, data: { ...existing.data, ...data }, updated_at: now };
      cache[kind] = rows.map((r) => (r.id === existing.id ? row : r));
      emit();
      try {
        if (sb) {
          const result = await sb.from('personal').update({ data: row.data, updated_at: now }).eq('id', existing.id).select('id').single();
          if (result.error) throw result.error;
        } else await saveLocal();
      } catch {
        if (loadedFor === owner) {
          cache[kind] = cache[kind]?.map(x => x === row ? existing : x);
          emit();
          fail('Changes could not be saved. Please retry.');
        }
        return null;
      }
      return row;
    }
    const row: PRow = { id: uuid(), kind, day, data, created_at: now };
    touched.set(row.id, Date.now());
    cache[kind] = [row, ...rows];
    emit();
    try {
      if (sb) {
        const result = await sb.from('personal').insert({ id: row.id, kind, day, data }).select('id').single();
        if (result.error) throw result.error;
      } else await saveLocal();
    } catch {
      if (loadedFor === owner) {
        cache[kind] = cache[kind]?.filter(x => x.id !== row.id);
        emit();
        fail('Entry could not be saved. Please retry.');
      }
      return null;
    }
    return row;
  }
  async function remove(id: string) {
    if (loadedFor !== owner) return false;
    const rows = cache[kind] ?? [];
    const before = rows.find(x => x.id === id);
    if (!before) return false;
    touched.set(id, Date.now());
    cache[kind] = rows.filter(r => r.id !== id);
    emit();
    try {
      if (sb) {
        const result = await sb.from('personal').delete().eq('id', id).select('id').single();
        if (result.error) throw result.error;
      } else await saveLocal();
      return true;
    } catch {
      if (loadedFor === owner) {
        const current = cache[kind] ?? [];
        if (!current.some(x => x.id === id)) cache[kind] = [before, ...current];
        emit();
        fail('Entry could not be deleted. Please retry.');
      }
      return false;
    }
  }
  return { rows, upsert, remove, reload: () => loadKind(kind), today: rows.find((r) => r.day === localDay()) };
}

export const MOOD_WORDS: Record<string, { icon: string; label: string }> = {
  sunny: { icon: '☀️', label: 'Sunny' },
  cloudy: { icon: '⛅', label: 'Cloudy' },
  rainy: { icon: '🌧️', label: 'Rainy' },
  stormy: { icon: '⛈️', label: 'Stormy' },
};
