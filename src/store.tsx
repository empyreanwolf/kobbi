import 'react-native-url-polyfill/auto';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Ev, Family, FamilyPrefs, Handover, Member, Settings } from './types';
import { DEV_MODE, SUPABASE_URL as SB_URL, SUPABASE_KEY as SB_KEY } from './config';
import { sampleBirth, sampleEvents } from './devtools';
import { loadSandbox, setSandbox } from './villageMock';

export const cloud = !!(SB_URL && SB_KEY);
/** Where the link in sign-in emails opens (must be listed under Supabase → Auth → URL Configuration). */
export const APP_WEB_URL = 'https://kobbi-five.vercel.app';
const redirectTo = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : APP_WEB_URL);
export const sb: SupabaseClient | null = cloud
  ? createClient(SB_URL, SB_KEY, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: Platform.OS === 'web' } })
  : null;

const LOCAL_KEY = 'kobbi:local:v1';
const SETTINGS_KEY = 'kobbi:settings:v2';
const OUTBOX_KEY = 'kobbi:outbox:v1';
const JOIN_KEY = 'kobbi:join:v1';
const DEV_KEY = 'kobbi:dev:v1';
const PRACTICE_KEY = 'kobbi:dev-practice:v1';

/** RFC4122 v4 id, generated on the device so a log shows instantly and survives being offline. */
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const isNetErr = (e: any) => /fetch|network|timeout|offline|Load failed|ECONN/i.test(String(e?.message ?? e));

/** Turn raw database errors into something a tired parent can read. */
export function friendly(e: any) {
  const m = String(e?.message ?? e);
  if (/row-level security|permission denied/i.test(m)) return "You don't have permission to do that.";
  if (/Invite code not found/i.test(m)) return 'That invite code was not found. Check the 6 characters and try again.';
  if (/anonymous sign-ins are disabled/i.test(m)) return 'Guest sign-in is unavailable. Please use your email.';
  if (/Token has expired|otp.*(expired|invalid)|invalid.*(otp|token)/i.test(m)) return 'That code is wrong or has expired. Use the latest code, or tap Resend code.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Please wait a minute and try again.';
  if (/Signups not allowed|User not found/i.test(m)) return 'No account found for that email. Choose Sign up instead.';
  if (/Error sending|smtp|email.*not.*authorized|not authorized to send/i.test(m)) return "We couldn't send the email right now. Please try again later, or continue as a guest.";
  if (isNetErr(e)) return "You're offline — your logs are saved on this phone and will sync when you're back online.";
  return m;
}

type Op =
  | { op: 'insert'; row: Ev }
  | { op: 'update'; id: string; patch: Partial<Ev> }
  | { op: 'delete'; id: string };

export interface AuthUser { id: string; email: string | null; anon: boolean }
export interface PendingJoin { family_id: string; member: Member; from_label?: string; role?: string }

interface State {
  ready: boolean;
  user: AuthUser | null;
  family: Family | null;
  members: Member[];
  events: Ev[]; // sorted newest first
  handovers: Handover[];
  meId: string | null;
  joinPending: PendingJoin | null;
  settings: Settings;
  error: string | null;
  toast: string | null;
  toastUndo: (() => void) | null;
  pending: number; // writes waiting to sync
  isMod: boolean;
  isDev: boolean; // developer mode on this phone
  devServer: boolean; // the server treats this guest account as a developer (real Village + moderator)
  devPractice: boolean; // developer chose the on-phone practice Village
}

export interface InviteOpts { label: string; invitee?: string; role: 'full' | 'view'; camera: boolean; hours: number }

interface Api extends State {
  me: Member | undefined;
  /** Guest developer: the Village shows the on-phone sandbox instead of the real community. */
  devSandbox: boolean;
  devStart(sample?: boolean): Promise<boolean>;
  setDev(on: boolean): Promise<void>;
  setPractice(on: boolean): Promise<void>;
  addSampleData(): Promise<boolean>;
  canLog: boolean;
  isAdmin: boolean;
  onDuty: Member | undefined;
  // auth
  passwordAuth(email: string, password: string, signup: boolean, name: string): Promise<'verify' | 'done' | undefined>;
  recoverPassword(email: string, code: string, password: string): Promise<void>;
  sendCode(email: string, mode: 'signup' | 'login'): Promise<boolean>;
  verifyCode(email: string, code: string, mode: 'signup' | 'login' | 'link'): Promise<boolean>;
  linkEmail(email: string): Promise<boolean>;
  continueAsGuest(): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<boolean>;
  // family
  createFamily(p: { babyName: string; birth: string; sex: 'male' | 'female' | null; weight?: number | null; length?: number | null; name: string; label: string; color: string }): Promise<boolean>;
  previewInvite(code: string): Promise<any>;
  requestJoin(code: string, name: string, label: string, color: string, preview?: any): Promise<boolean>;
  cancelJoin(): Promise<void>;
  updateMe(p: Partial<Member>): Promise<void>;
  updateFamily(p: Partial<Family>): Promise<void>;
  updatePrefs(p: Partial<FamilyPrefs>): Promise<void>;
  setMember(id: string, p: Partial<Member>): Promise<boolean>;
  removeMember(id: string): Promise<boolean>;
  createInvite(o: InviteOpts): Promise<{ code: string; expires_at: string; id: string } | null>;
  listInvites(): Promise<any[]>;
  revokeInvite(id: string): Promise<void>;
  // records
  addEvent(e: Omit<Ev, 'id' | 'family_id' | 'member_id'> & { id?: string }): Promise<Ev | undefined>;
  updateEvent(id: string, patch: Partial<Ev>): Promise<boolean>;
  deleteEvent(id: string): Promise<void>;
  // duty
  takeDuty(): Promise<void>;
  requestHandover(toMember: string, note: string): Promise<boolean>;
  cancelHandover(id: string): Promise<void>;
  respondHandover(id: string, accept: boolean): Promise<boolean>;
  // misc
  setSettings(p: Partial<Settings>): void;
  refresh(): Promise<void>;
  clearError(): void;
  say(msg: string, undo?: () => void): void;
  fail(e: unknown): void;
}

const Ctx = createContext<Api | null>(null);
export const useKobbi = () => useContext(Ctx)!;

const sortEv = (a: Ev[]) => a.map(row => ({row, time: Date.parse(row.started_at)}))
  .sort((x, y) => y.time - x.time).map(item => item.row);
export const defaultSettings: Settings = {
  theme: 'oat', night: 'auto', nightFrom: 21, nightTo: 6, contrast: false, reduceMotion: false, largeText: false,
  shortcuts: ['feed', 'diaper', 'pump'], wakeToFeed: true, remindersOn: true, stashOn: false, monitorOn: true, questsOn: true,
  pumpInMore: true, solidsOn: true, lockPrivate: false, emergency: '995', readAt: 0, dismissedTips: [], entryLook: 'purple',
  backupPhone: false, backupGoogle: false, backupKinds: ['portrait', 'milestone', 'baby', 'monitor'],
};

async function fetchAllEvents(familyId: string) {
  const all: Ev[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await sb!.from('events').select('*').eq('family_id', familyId).order('started_at', { ascending: false }).order('id').range(from, from + 999);
    if (r.error) throw r.error;
    all.push(...((r.data ?? []) as Ev[]));
    if (!r.data || r.data.length < 1000 || from > 50_000) break;
  }
  return all;
}

const toUser = (u: any): AuthUser | null => (u ? { id: u.id, email: u.email ?? null, anon: !!u.is_anonymous } : null);
const empty = { family: null, members: [], events: [], handovers: [], meId: null, joinPending: null } as const;

export function KobbiProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>({ ready: false, user: null, ...empty, members: [], events: [], handovers: [], settings: defaultSettings, error: null, toast: null, toastUndo: null, pending: 0, isMod: false, isDev: false, devServer: false, devPractice: false });
  const ref = useRef(s);
  React.useLayoutEffect(() => { ref.current = s; }, [s]);
  const patch = useCallback((p: Partial<State> | ((st: State) => Partial<State>)) => setS((st) => ({ ...st, ...(typeof p === 'function' ? p(st) : p) })), []);
  const fail = useCallback((e: unknown) => patch({ error: friendly(e) }), [patch]);
  const toastT = useRef<any>(null);
  // a background note (offline save, sleep auto-ended) stays visible when a screen confirms its save right after
  const sticky = useRef<{ text: string; at: number } | null>(null);
  const note = (text: string) => {
    sticky.current = { text, at: Date.now() };
  };
  const say = useCallback((msg: string, undo?: () => void) => {
    const st = sticky.current;
    if (st && Date.now() - st.at < 2500 && !msg.includes(st.text)) msg = `${msg} · ${st.text}`;
    patch({ toast: msg, toastUndo: undo ? () => { clearTimeout(toastT.current); patch({ toast: null, toastUndo: null }); undo(); } : null });
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => patch({ toast: null, toastUndo: null }), undo ? 8000 : 2600);
  }, [patch]);

  // ids this phone changed in the last few seconds: their realtime echoes can arrive late and are skipped,
  // so a quick second edit isn't briefly undone by the echo of the first
  const recentLocal = useRef(new Map<string, number>());
  const markLocal = (id: string) => {
    const now = Date.now();
    for (const [key, time] of recentLocal.current) if (now - time >= 6000) recentLocal.current.delete(key);
    recentLocal.current.set(id, now);
  };

  // ---------- offline outbox ----------
  const outbox = useRef<Op[]>([]);
  const flushing = useRef(false);
  const saveOutbox = useCallback(() => {
    AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox.current));
    patch({ pending: outbox.current.length });
  }, [patch]);
  const runOp = async (o: Op) => {
    const r = o.op === 'insert'
      ? await sb!.from('events').upsert(o.row, { onConflict: 'id', ignoreDuplicates: true })
      : o.op === 'update'
        ? await sb!.from('events').update(o.patch).eq('id', o.id).select('id').single()
        : await sb!.from('events').delete().eq('id', o.id);
    if (r.error) throw r.error;
  };
  const flush = useCallback(async () => {
    if (!sb || flushing.current || !outbox.current.length) return;
    flushing.current = true;
    try {
      while (outbox.current.length) {
        const pending = outbox.current[0];
        try {
          await runOp(pending);
        } catch (e) {
          if (isNetErr(e)) break;
          fail(e);
        }
        if (outbox.current[0] !== pending) break;
        outbox.current.shift();
        saveOutbox();
      }
    } finally {
      flushing.current = false;
    }
  }, [fail, saveOutbox]);
  const write = useCallback(async (o: Op) => {
    if (!sb) return;
    if (outbox.current.length) {
      outbox.current.push(o);
      saveOutbox();
      return flush();
    }
    try {
      await runOp(o);
    } catch (e) {
      if (isNetErr(e)) {
        outbox.current.push(o);
        saveOutbox();
        say('Saved on this phone · will sync when online');
        note('on this phone, will sync when online');
      } else throw e;
    }
  }, [flush, saveOutbox, say]);

  // ---------- persistence ----------
  useEffect(() => {
    if (cloud || !s.ready) return;
    AsyncStorage.setItem(LOCAL_KEY, JSON.stringify({ family: s.family, members: s.members, events: s.events, meId: s.meId }));
  }, [s.family, s.members, s.events, s.meId, s.ready]);

  // settings: on this phone, and copied to the account so they follow the person
  const settingsRow = useRef<string | null>(null);
  const settingsTimer = useRef<any>(null);
  useEffect(() => {
    if (!s.ready) return;
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s.settings));
    if (!sb || !s.user) return;
    clearTimeout(settingsTimer.current);
    settingsTimer.current = setTimeout(async () => {
      const data = { ...s.settings, readAt: undefined };
      if (settingsRow.current) await sb!.from('personal').update({ data, updated_at: new Date().toISOString() }).eq('id', settingsRow.current);
      else {
        const r = await sb!.from('personal').insert({ kind: 'settings', data }).select('id').single();
        if (r.data && ref.current.user?.id === s.user?.id) settingsRow.current = r.data.id;
      }
    }, 1500);
    return () => clearTimeout(settingsTimer.current);
  }, [s.settings, s.ready, s.user]);

  // ---------- cloud loading ----------
  const loadFamily = useCallback(async (familyId: string, userId: string) => {
    const [f, m, evs, h] = await Promise.all([
      sb!.from('families').select('*').eq('id', familyId).single(),
      sb!.from('members').select('*').eq('family_id', familyId).order('created_at'),
      fetchAllEvents(familyId),
      sb!.from('handovers').select('*').eq('family_id', familyId).order('created_at', { ascending: false }).limit(60),
    ]);
    if (f.error) throw f.error;
    if (m.error) throw m.error;
    const members = (m.data ?? []) as Member[];
    let events = evs;
    for (const o of outbox.current) {
      if (o.op === 'insert' && o.row.family_id !== familyId) continue;
      if (o.op === 'insert') events = [o.row, ...events.filter((e) => e.id !== o.row.id)];
      else if (o.op === 'update') events = events.map((e) => (e.id === o.id ? { ...e, ...o.patch } : e));
      else events = events.filter((e) => e.id !== o.id);
    }
    patch({ family: f.data as Family, members, events: sortEv(events), handovers: (h.data ?? []) as Handover[], meId: members.find((x) => x.user_id === userId)?.id ?? null, joinPending: null });
  }, [patch]);

  const loadUser = useCallback(async (u: AuthUser) => {
    const [mine, st, mod] = await Promise.all([
      sb!.from('members').select('*').eq('user_id', u.id).order('created_at', { ascending: false }),
      sb!.from('personal').select('id,data').eq('kind', 'settings').limit(1),
      (async () => {
        // developer phones: register this guest account so the server lets it into the real Village
        let dev = false;
        if (DEV_MODE && u.anon && (await AsyncStorage.getItem(DEV_KEY)) === '1') {
          const r = await sb!.rpc('register_dev');
          dev = r.data === true;
        }
        const m = await sb!.rpc('is_mod');
        return { dev, mod: m.data === true };
      })().catch(() => ({ dev: false, mod: false })),
    ]);
    if (mine.error) throw mine.error;
    if (st.data?.[0]) {
      settingsRow.current = st.data[0].id;
      patch((cur) => ({ settings: { ...defaultSettings, ...st.data![0].data, readAt: cur.settings.readAt } }));
    }
    patch({ isMod: mod.mod, devServer: mod.dev });
    const rows = (mine.data ?? []) as Member[];
    const active = rows.find((r) => r.status === 'active' && (!r.expires_at || new Date(r.expires_at).getTime() > Date.now()));
    if (active) return loadFamily(active.family_id, u.id);
    const pend = rows.find((r) => r.status === 'pending');
    if (pend) {
      const extra = JSON.parse((await AsyncStorage.getItem(JOIN_KEY)) || '{}');
      patch({ ...empty, members: [], events: [], handovers: [], joinPending: { family_id: pend.family_id, member: pend, ...extra } });
    } else patch({ ...empty, members: [], events: [], handovers: [] });
  }, [loadFamily, patch]);

  const refresh = useCallback(async () => {
    if (!sb) return;
    try {
      const { data } = await sb.auth.getSession();
      const u = toUser(data.session?.user);
      patch({ user: u });
      if (!u) return patch({ ...empty, members: [], events: [], handovers: [] });
      await loadUser(u);
      await flush();
    } catch (e) {
      if (!isNetErr(e)) fail(e);
    }
  }, [loadUser, flush, fail, patch]);

  useEffect(() => {
    (async () => {
      const [raw, ob, dev, practice] = await Promise.all([AsyncStorage.getItem(SETTINGS_KEY), AsyncStorage.getItem(OUTBOX_KEY), AsyncStorage.getItem(DEV_KEY), AsyncStorage.getItem(PRACTICE_KEY)]);
      if (DEV_MODE && dev === '1') patch({ isDev: true, devPractice: practice === '1' });
      const settings = raw ? { ...defaultSettings, ...JSON.parse(raw) } : defaultSettings;
      outbox.current = ob ? JSON.parse(ob) : [];
      if (!sb) {
        const l = await AsyncStorage.getItem(LOCAL_KEY);
        patch({ ...(l ? JSON.parse(l) : {}), settings, ready: true, user: { id: 'local', email: null, anon: true } });
        return;
      }
      patch({ settings, pending: outbox.current.length });
      await refresh();
      patch({ ready: true });
    })();
  }, [patch, refresh]);

  // developer Village: the real community when the server allows it, else (or by choice) a practice one on this phone
  const devSandbox = DEV_MODE && s.isDev && !!s.user?.anon && (s.devPractice || !s.devServer);
  setSandbox(devSandbox);
  useEffect(() => {
    if (devSandbox && s.user) loadSandbox(s.user.id);
  }, [devSandbox, s.user]);

  // while waiting for approval, check every 15 s
  useEffect(() => {
    if (!s.joinPending) return;
    const t = setInterval(() => refresh(), 15_000);
    return () => clearInterval(t);
  }, [s.joinPending, refresh]);

  useEffect(() => {
    if (!sb) return;
    let last = Date.now();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && Date.now() - last > 15_000) {
        last = Date.now();
        refresh();
      }
    });
    const t = setInterval(() => flush(), 30_000);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [refresh, flush]);

  // ---------- realtime ----------
  const familyId = s.family?.id;
  useEffect(() => {
    if (!sb || !familyId) return;
    let firstJoin = true;
    const up = <T extends { id: string }>(key: 'events' | 'members' | 'handovers', p: any, sort?: (a: T[]) => T[]) =>
      patch((st) => {
        const list = st[key] as unknown as T[];
        if (p.eventType === 'DELETE') return { [key]: list.filter((e) => e.id !== p.old.id) } as any;
        const row = p.new as T;
        const next = [row, ...list.filter((e) => e.id !== row.id)];
        return { [key]: sort ? sort(next) : next } as any;
      });
    const ch = sb
      .channel('fam-' + familyId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `family_id=eq.${familyId}` }, (p) => {
        const id = (p.new as Ev)?.id ?? (p.old as Ev)?.id;
        const t = id ? recentLocal.current.get(id) : undefined;
        if (t && Date.now() - t < 6000 && p.eventType !== 'DELETE') return;
        up<Ev>('events', p, sortEv);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `family_id=eq.${familyId}` }, (p) => {
        up<Member>('members', p, (a) => [...a].sort((x, y) => (x.created_at ?? '').localeCompare(y.created_at ?? '')));
        // my own access was removed or changed
        if (p.eventType === 'DELETE' && (p.old as Member).id === ref.current.meId) refresh();
        if (p.eventType === 'UPDATE' && (p.new as Member).id === ref.current.meId && (p.new as Member).status !== 'active') refresh();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'handovers', filter: `family_id=eq.${familyId}` }, (p) =>
        up<Handover>('handovers', p, (a) => [...a].sort((x, y) => y.created_at.localeCompare(x.created_at))))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'families', filter: `id=eq.${familyId}` }, (p) => patch({ family: p.new as Family }))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (!firstJoin) refresh();
          firstJoin = false;
        }
      });
    return () => {
      sb.removeChannel(ch);
    };
  }, [familyId, patch, refresh]);

  // ---------- actions ----------
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  useEffect(() => {
    const now = Date.now();
    const next = Math.min(...s.members.map(m => Date.parse(m.expires_at ?? '')).filter(t => t > checkedAt));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => {
      setCheckedAt(Date.now());
      if (Date.now() >= next) void refresh();
    }, Math.max(1, Math.min(next - now, 2147483647)));
    return () => clearTimeout(timer);
  }, [s.members, checkedAt, refresh]);
  const api: Api = useMemo(() => {
    const eligible = (m: Member) => (!m.status || m.status === 'active') && (!m.expires_at || Date.parse(m.expires_at) > checkedAt);
    const me = s.members.find((m) => m.id === s.meId && eligible(m));
    const run = async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await f();
      } catch (e) {
        fail(e);
      }
    };

    const updateEvent: Api['updateEvent'] = async (id, p) => {
      markLocal(id);
      patch((cur) => ({ events: sortEv(cur.events.map((x) => (x.id === id ? { ...x, ...p } : x))) }));
      try {
        await write({ op: 'update', id, patch: p });
        return true;
      } catch (e) {
        fail(e);
        refresh();
        return false;
      }
    };

    const addEvent: Api['addEvent'] = async (e) => {
      const st = ref.current;
      if (!st.family) return;
      const row: Ev = { note: null, ended_at: null, ...e, id: e.id ?? uuid(), family_id: st.family.id, member_id: st.meId };
      markLocal(row.id);
      patch((cur) => ({ events: sortEv([row, ...cur.events.filter((x) => x.id !== row.id)]) }));
      try {
        await write({ op: 'insert', row });
        if (row.type === 'feed' || row.type === 'diaper') {
          const asleep = ref.current.events.find((x) => x.type === 'sleep' && !x.ended_at && Date.parse(x.started_at) < Date.parse(row.started_at));
          if (asleep && await updateEvent(asleep.id, { ended_at: row.started_at })) {
            const msg = `sleep ended at ${new Date(row.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
            say(msg.charAt(0).toUpperCase() + msg.slice(1));
            note(msg);
          }
        }
        return row;
      } catch (err) {
        patch((cur) => ({ events: cur.events.filter((x) => x.id !== row.id) }));
        fail(err);
      }
    };

    const updateFamily: Api['updateFamily'] = async (p) => {
      const st = ref.current;
      if (!st.family) return;
      patch((cur) => ({ family: cur.family ? { ...cur.family, ...p } : cur.family }));
      if (sb) {
        const r = await sb.from('families').update(p).eq('id', st.family.id).select('id');
        if (r.error || !r.data?.length) {
          fail(r.error ?? 'permission denied');
          refresh();
        }
      }
    };

    const afterAuth = async () => {
      const { data } = await sb!.auth.getSession();
      const u = toUser(data.session?.user);
      patch({ user: u });
      if (u) await loadUser(u);
    };

    return {
      ...s,
      me,
      devSandbox,
      isMod: s.isMod || devSandbox,
      async setDev(on) {
        await AsyncStorage.setItem(DEV_KEY, on ? '1' : '0');
        patch({ isDev: on });
        if (sb && ref.current.user?.anon) {
          // switching on registers this account; off just stops treating it as a developer on this phone
          const r = on ? await sb.rpc('register_dev') : null;
          const m = await sb.rpc('is_mod');
          patch({ devServer: on && r?.data === true, isMod: on && m.data === true });
        }
      },
      async setPractice(on) {
        await AsyncStorage.setItem(PRACTICE_KEY, on ? '1' : '0');
        patch({ devPractice: on });
      },
      async devStart(sample = true) {
        return !!(await run(async () => {
          if (!sb) throw new Error('Needs cloud sync');
          await AsyncStorage.setItem(DEV_KEY, '1');
          patch({ isDev: true });
          let uid = ref.current.user?.id;
          if (!uid) {
            const r = await sb.auth.signInAnonymously();
            if (r.error) throw r.error;
            uid = r.data.user!.id;
            patch({ user: toUser(r.data.user) });
          }
          const reg = await sb.rpc('register_dev');
          patch({ devServer: reg.data === true, isMod: reg.data === true });
          const birth = sampleBirth();
          const f = await sb.rpc('create_family2', { p_baby_name: 'Dev Baby', p_baby_birth: birth, p_sex: 'male', p_weight: 3.2, p_length: 50, p_name: 'Dev', p_label: 'Mama', p_color: '#E8A87C' });
          if (f.error) throw f.error;
          const fid = f.data as string;
          if (sample) {
            const m = await sb.from('members').select('id').eq('family_id', fid).eq('user_id', uid).single();
            if (m.error) throw m.error;
            const ins = await sb.from('events').insert(sampleEvents(fid, m.data.id, birth));
            if (ins.error) throw ins.error;
          }
          patch((cur) => ({ settings: { ...cur.settings, stashOn: true, monitorOn: true, questsOn: true, solidsOn: true } }));
          await loadFamily(fid, uid);
          return true;
        }));
      },
      async addSampleData() {
        const st = ref.current;
        if (!sb || !st.family || !st.meId) return false;
        return !!(await run(async () => {
          const ins = await sb!.from('events').insert(sampleEvents(st.family!.id, st.meId!, st.family!.baby_birth));
          if (ins.error) throw ins.error;
          patch((cur) => ({ settings: { ...cur.settings, stashOn: true } }));
          await refresh();
          return true;
        }));
      },
      canLog: !!me && me.role !== 'view' && me.status !== 'pending',
      isAdmin: me?.role === 'owner',
      onDuty: s.members.find((m) => m.on_duty && eligible(m)),
      clearError: () => patch({ error: null }),
      say,
      fail,
      setSettings: (p) => patch((st) => ({ settings: { ...st.settings, ...p } })),
      refresh,
      addEvent,
      updateEvent,

      async passwordAuth(email, password, signup, name) {
        return run(async () => {
          const credentials = { email: email.trim().toLowerCase(), password };
          const result = signup
            ? await sb!.auth.signUp({ ...credentials, options: { data: { full_name: name.trim() }, emailRedirectTo: redirectTo() } })
            : await sb!.auth.signInWithPassword(credentials);
          if (result.error) throw result.error;
          if (!result.data.session) return 'verify' as const;
          await afterAuth();
          return 'done' as const;
        });
      },
      async recoverPassword(email, code, password) {
        await run(async () => {
          const verified = await sb!.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
          if (verified.error) throw verified.error;
          const updated = await sb!.auth.updateUser({ password });
          if (updated.error) {
            await sb!.auth.signOut({ scope: 'local' });
            throw updated.error;
          }
          await afterAuth();
        });
      },
      async sendCode(email, mode) {
        return !!(await run(async () => {
          const r = await sb!.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: mode === 'signup', emailRedirectTo: redirectTo() } });
          if (r.error) throw r.error;
          return true;
        }));
      },
      async linkEmail(email) {
        return !!(await run(async () => {
          const r = await sb!.auth.updateUser({ email: email.trim().toLowerCase() }, { emailRedirectTo: redirectTo() });
          if (r.error) throw r.error;
          return true;
        }));
      },
      async verifyCode(email, code, mode) {
        return !!(await run(async () => {
          const r = await sb!.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: mode === 'link' ? 'email_change' : 'email' });
          if (r.error) throw r.error;
          await afterAuth();
          return true;
        }));
      },
      async continueAsGuest() {
        await run(async () => {
          const r = await sb!.auth.signInAnonymously();
          if (r.error) throw r.error;
          await afterAuth();
        });
      },
      async signOut() {
        await flush();
        if (outbox.current.length) {
          fail('Some records are still waiting to sync. Reconnect and try logging out again.');
          return;
        }
        if (sb) {
          const { error } = await sb.auth.signOut({ scope: 'local' });
          if (error) { fail(error); return; }
        }
        clearTimeout(settingsTimer.current);
        outbox.current = [];
        settingsRow.current = null;
        await AsyncStorage.multiRemove([LOCAL_KEY, OUTBOX_KEY, JOIN_KEY, 'kobbi:nursing:v2', 'kobbi:pump:v1']).catch(fail);
        patch({ ...empty, members: [], events: [], handovers: [], user: null, pending: 0, isMod: false, devServer: false, settings: defaultSettings });
      },
      async deleteAccount() {
        return !!(await run(async () => {
          const r = await sb!.rpc('delete_my_account');
          if (r.error) throw r.error;
          clearTimeout(settingsTimer.current);
          settingsRow.current = null;
          outbox.current = [];
          await AsyncStorage.multiRemove([LOCAL_KEY, OUTBOX_KEY, JOIN_KEY, SETTINGS_KEY, 'kobbi:nursing:v2', 'kobbi:pump:v1']);
          await sb!.auth.signOut({ scope: 'local' }).catch(() => {});
          patch({ ...empty, members: [], events: [], handovers: [], user: null, pending: 0, isMod: false, devServer: false, settings: defaultSettings });
          return true;
        }));
      },

      async createFamily(p) {
        return !!(await run(async () => {
          if (!sb) {
            const fid = uuid();
            const mid = uuid();
            patch({
              family: { id: fid, baby_name: p.babyName, baby_birth: p.birth, baby_sex: p.sex, invite_code: 'LOCAL', birth_weight: p.weight, birth_length: p.length, prefs: {} },
              members: [{ id: mid, family_id: fid, name: p.name, label: p.label, role: 'owner', on_duty: true, color: p.color, status: 'active' }],
              events: [],
              meId: mid,
            });
            return true;
          }
          const r = await sb.rpc('create_family2', { p_baby_name: p.babyName, p_baby_birth: p.birth, p_sex: p.sex ?? '', p_weight: p.weight ?? null, p_length: p.length ?? null, p_name: p.name, p_label: p.label, p_color: p.color });
          if (r.error) throw r.error;
          await loadFamily(r.data as string, ref.current.user!.id);
          return true;
        }));
      },
      async previewInvite(code) {
        const r = await sb!.rpc('invite_preview', { p_code: code.trim() });
        if (r.error) return { ok: false, reason: friendly(r.error) };
        return r.data;
      },
      async requestJoin(code, name, label, color, preview) {
        return !!(await run(async () => {
          const r = await sb!.rpc('request_join', { p_code: code.trim(), p_name: name, p_label: label, p_color: color });
          if (r.error) throw r.error;
          await AsyncStorage.setItem(JOIN_KEY, JSON.stringify({ from_label: preview?.from_label, role: preview?.role }));
          await loadUser(ref.current.user!);
          return true;
        }));
      },
      async cancelJoin() {
        const jp = ref.current.joinPending;
        if (!jp) return;
        const done = await run(async () => {
          const r = await sb!.from('members').delete().eq('id', jp.member.id).select('id');
          if (r.error) throw r.error;
          if (!r.data?.length) throw new Error('permission denied');
          return true;
        });
        if (!done) return;
        await AsyncStorage.removeItem(JOIN_KEY);
        patch({ joinPending: null });
      },

      async updateMe(p) {
        const st = ref.current;
        if (!st.meId) return;
        patch((cur) => ({ members: cur.members.map((m) => (m.id === st.meId ? { ...m, ...p } : m)) }));
        if (sb) {
          const r = await sb.from('members').update(p).eq('id', st.meId).select('id');
          if (r.error || !r.data?.length) {
            fail(r.error ?? 'permission denied');
            refresh();
          }
        }
      },
      async setMember(id, p) {
        patch((cur) => ({ members: cur.members.map((m) => (m.id === id ? { ...m, ...p } : m)) }));
        if (!sb) return true;
        const r = await sb.from('members').update(p).eq('id', id).select('id');
        if (r.error || !r.data?.length) {
          fail(r.error ?? 'permission denied');
          refresh();
          return false;
        }
        return true;
      },
      async removeMember(id) {
        if (!sb) return false;
        const r = await sb.from('members').delete().eq('id', id).select('id');
        if (r.error || !r.data?.length) {
          fail(r.error ?? 'permission denied');
          return false;
        }
        patch((cur) => ({ members: cur.members.filter((m) => m.id !== id) }));
        return true;
      },
      updateFamily,
      async updatePrefs(p) {
        const f = ref.current.family;
        if (!f) return;
        await updateFamily({ prefs: { ...(f.prefs ?? {}), ...p } });
      },
      async createInvite(o) {
        const st = ref.current;
        return (await run(async () => {
          const r = await sb!.from('invites').insert({
            family_id: st.family!.id, created_by: st.meId, label: o.label, invitee: o.invitee || null, role: o.role, camera: o.camera,
            expires_at: new Date(Date.now() + o.hours * 3600_000).toISOString(),
          }).select('id,code,expires_at').single();
          if (r.error) throw r.error;
          return r.data as any;
        })) ?? null;
      },
      async listInvites() {
        const r = await sb!.from('invites').select('*').eq('family_id', ref.current.family!.id).order('created_at', { ascending: false }).limit(20);
        return r.data ?? [];
      },
      async revokeInvite(id) {
        await run(async () => {
          const r = await sb!.from('invites').update({ revoked: true }).eq('id', id);
          if (r.error) throw r.error;
        });
      },

      async deleteEvent(id) {
        const before = ref.current.events.find(e => e.id === id);
        patch((cur) => ({ events: cur.events.filter((x) => x.id !== id) }));
        try {
          await write({ op: 'delete', id });
        } catch (e) {
          if (before) patch(cur => cur.family?.id === before.family_id && !cur.events.some(e => e.id === id)
            ? { events: sortEv([...cur.events, before]) } : {});
          fail(e);
        }
      },

      async takeDuty() {
        const st = ref.current;
        patch((cur) => ({ members: cur.members.map((m) => ({ ...m, on_duty: m.id === st.meId })) }));
        if (!sb) return;
        const r = await sb.rpc('take_duty', { p_family: st.family!.id });
        if (r.error) {
          fail(r.error);
          refresh();
        }
      },
      async requestHandover(to, note) {
        const st = ref.current;
        return !!(await run(async () => {
          const r = await sb!.from('handovers').insert({ family_id: st.family!.id, from_member: st.meId, to_member: to, note }).select('*').single();
          if (r.error) throw r.error;
          patch((cur) => ({ handovers: [r.data as Handover, ...cur.handovers.filter((h) => h.id !== r.data.id)] }));
          return true;
        }));
      },
      async cancelHandover(id) {
        await run(async () => {
          const r = await sb!.from('handovers').update({ status: 'cancelled' }).eq('id', id);
          if (r.error) throw r.error;
          patch((cur) => ({ handovers: cur.handovers.map((h) => (h.id === id ? { ...h, status: 'cancelled' } : h)) }));
        });
      },
      async respondHandover(id, accept) {
        return !!(await run(async () => {
          const r = await sb!.rpc('respond_handover', { p_id: id, p_accept: accept });
          if (r.error) throw r.error;
          // show the result straight away; the refresh below confirms it
          const me = ref.current.meId;
          patch((cur) => ({
            handovers: cur.handovers.filter((h) => h.id !== id),
            members: accept ? cur.members.map((m) => ({ ...m, on_duty: m.id === me })) : cur.members,
          }));
          await refresh();
          return true;
        }));
      },
    } as Api;
  }, [s, devSandbox, checkedAt, loadFamily, loadUser, patch, write, refresh, flush, fail, say]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
