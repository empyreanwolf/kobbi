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

async function loadKind(kind: Kind) {
  if (sb) {
    const r = await sb.from('personal').select('*').eq('kind', kind).order('created_at', { ascending: false }).limit(400);
    cache[kind] = (r.data ?? []) as PRow[];
  } else {
    const all: PRow[] = JSON.parse((await AsyncStorage.getItem(LKEY)) || '[]');
    cache[kind] = all.filter((x) => x.kind === kind);
  }
  emit();
}

async function saveLocal() {
  const all = Object.values(cache).flatMap((x) => x ?? []);
  await AsyncStorage.setItem(LKEY, JSON.stringify(all));
}

export function usePersonal(kind: Kind) {
  const { user } = useKobbi();
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    if (!cache[kind]) loadKind(kind);
    return () => {
      subs.delete(f);
    };
  }, [kind]);
  useEffect(() => {
    // a different account signed in on this phone
    delete cache[kind];
    loadKind(kind);
  }, [user?.id]);
  const rows = cache[kind] ?? [];

  async function upsert(data: any, day: string | null = null, id?: string): Promise<PRow | null> {
    const existing = id ? rows.find((r) => r.id === id) : day ? rows.find((r) => r.day === day) : undefined;
    const now = new Date().toISOString();
    if (existing) {
      const row = { ...existing, data: { ...existing.data, ...data }, updated_at: now };
      cache[kind] = rows.map((r) => (r.id === existing.id ? row : r));
      emit();
      if (sb) await sb.from('personal').update({ data: row.data, updated_at: now }).eq('id', existing.id);
      else await saveLocal();
      return row;
    }
    const row: PRow = { id: uuid(), kind, day, data, created_at: now };
    cache[kind] = [row, ...rows];
    emit();
    if (sb) {
      const r = await sb.from('personal').insert({ id: row.id, kind, day, data }).select('*').single();
      if (r.error) {
        cache[kind] = (cache[kind] ?? []).filter((x) => x.id !== row.id);
        emit();
        return null;
      }
    } else await saveLocal();
    return row;
  }
  async function remove(id: string) {
    cache[kind] = rows.filter((r) => r.id !== id);
    emit();
    if (sb) await sb.from('personal').delete().eq('id', id);
    else await saveLocal();
  }
  return { rows, upsert, remove, reload: () => loadKind(kind), today: rows.find((r) => r.day === localDay()) };
}

export const MOOD_WORDS: Record<string, { icon: string; label: string }> = {
  sunny: { icon: '☀️', label: 'Sunny' },
  cloudy: { icon: '⛅', label: 'Cloudy' },
  rainy: { icon: '🌧️', label: 'Rainy' },
  stormy: { icon: '⛈️', label: 'Stormy' },
};
