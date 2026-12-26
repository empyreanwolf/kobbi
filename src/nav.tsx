import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, RefreshControl, ScrollView, View } from 'react-native';
import { useKobbi } from './store';

export type TabKey = 'home' | 'log' | 'quests' | 'journey' | 'village' | 'me';
export interface Route { name: string; params?: any; key: string }

interface Nav {
  tab: TabKey;
  setTab(t: TabKey): void;
  stack: Route[];
  push(name: string, params?: any): void;
  pop(): void;
  replace(name: string, params?: any): void;
  reset(tab?: TabKey): void;
  params: any;
}

/** A screen with unsaved work can take over Android's back button. */
export const backGuard: { current: (() => boolean) | null } = { current: null };

const Ctx = createContext<Nav | null>(null);
/** Params of the screen currently being rendered (each stacked screen keeps its own). */
const RouteCtx = createContext<Route | null>(null);
export const useRoute = () => useContext(RouteCtx);
export const RouteProvider = RouteCtx.Provider;
export const useNav = (): Nav => {
  const n = useContext(Ctx)!;
  const r = useContext(RouteCtx);
  return useMemo(() => ({ ...n, params: r?.params }), [n, r]);
};

/** True while this screen is the one on top (use it to refresh when the person comes back). */
export function useIsTop() {
  const n = useContext(Ctx)!;
  const r = useContext(RouteCtx);
  const top = n.stack[n.stack.length - 1];
  return r ? top?.key === r.key : n.stack.length === 0;
}

let n = 0;
export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTabS] = useState<TabKey>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const ref = useRef(stack);
  React.useLayoutEffect(() => { ref.current = stack; }, [stack]);
  const push = useCallback((name: string, params?: any) => setStack((s) => [...s, { name, params, key: `${name}-${++n}` }]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const replace = useCallback((name: string, params?: any) => setStack((s) => [...s.slice(0, -1), { name, params, key: `${name}-${++n}` }]), []);
  const reset = useCallback((t?: TabKey) => {
    setStack([]);
    if (t) setTabS(t);
  }, []);
  const setTab = useCallback((t: TabKey) => {
    setStack([]);
    setTabS(t);
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backGuard.current?.()) return true;
      if (ref.current.length) {
        pop();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [pop]);
  const v = useMemo(() => ({ tab, setTab, stack, push, pop, replace, reset, params: stack[stack.length - 1]?.params }), [tab, stack, setTab, push, pop, replace, reset]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/** Scrollable page body with pull-to-refresh. */
export function Page({ children, gap = 14 }: { children: React.ReactNode; gap?: number }) {
  const k = useKobbi();
  const [busy, setBusy] = useState(false);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 18, paddingBottom: 48, gap, maxWidth: 560, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={async () => { setBusy(true); await k.refresh(); setBusy(false); }} />}
    >
      {children}
      <View style={{ height: 8 }} />
    </ScrollView>
  );
}
