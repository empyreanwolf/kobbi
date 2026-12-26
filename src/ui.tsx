import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Path, Rect } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { THEMES, Theme, contrasted } from './theme';
import { useKobbi } from './store';
import { Settings } from './types';

/** Share text; where the device can't share (many desktop browsers) copy it instead. */
export async function shareText(message: string, say: (m: string) => void) {
  try {
    if (Platform.OS === 'web' && !(navigator as any).share) throw new Error('no share');
    await Share.share({ message });
  } catch (e: any) {
    if (/abort|cancel/i.test(String(e?.message ?? e))) return;
    await copyText(message, say, 'Sharing isn’t available here — copied instead');
  }
}
export async function copyText(text: string, say: (m: string) => void, ok = 'Copied') {
  try {
    await Clipboard.setStringAsync(text);
    say(ok);
  } catch {
    say('Couldn’t copy on this device');
  }
}

/** Open a sheet right after closing another one (iOS ignores a modal presented mid-dismiss). */
export const afterSheet = (f: () => void) => setTimeout(f, Platform.OS === 'ios' ? 450 : 0);

export function isNightNow(s: Settings, d = new Date()) {
  if (s.night === 'night') return true;
  if (s.night === 'day') return false;
  const h = d.getHours();
  return s.nightFrom > s.nightTo ? h >= s.nightFrom || h < s.nightTo : h >= s.nightFrom && h < s.nightTo;
}

export function themeFor(s: Settings): Theme {
  const base = isNightNow(s) ? THEMES.amber : THEMES[s.theme === 'amber' ? 'oat' : s.theme] ?? THEMES.oat;
  return s.contrast ? contrasted(base) : base;
}

export const useTheme = (): Theme => {
  const s = useKobbi().settings;
  return useMemo(() => themeFor(s), [s.theme, s.night, s.nightFrom, s.nightTo, s.contrast, Math.floor(Date.now() / 600_000)]);
};

/** Re-render every `ms` so timers/relative times stay fresh. */
export function useTick(ms = 1000) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const t = useTheme();
  const st = [s.card, { backgroundColor: t.card, borderColor: t.border }, style];
  if (onPress) return <Pressable onPress={onPress} style={({ pressed }) => [st, { opacity: pressed ? 0.8 : 1 }]}>{children}</Pressable>;
  return <View style={st}>{children}</View>;
}

export function T({ children, sub, size = 15, bold, center, style, lines }: { children: React.ReactNode; sub?: boolean; size?: number; bold?: boolean; center?: boolean; style?: any; lines?: number }) {
  const t = useTheme();
  const big = useKobbi().settings.largeText;
  return (
    <Text numberOfLines={lines} style={[{ color: sub ? t.sub : t.text, fontSize: big ? Math.round(size * 1.18) : size, fontWeight: bold ? '700' : '400', textAlign: center ? 'center' : 'left' }, style]}>
      {children}
    </Text>
  );
}

export function Btn({ label, onPress, kind = 'primary', disabled, style, small, testID }: { label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'soft' | 'accent'; disabled?: boolean; style?: StyleProp<ViewStyle>; small?: boolean; testID?: string }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.ink : kind === 'accent' ? t.accent : kind === 'danger' ? t.danger : kind === 'soft' ? t.soft : 'transparent';
  const fg = kind === 'primary' ? t.inkText : kind === 'accent' ? t.accentText : kind === 'danger' ? '#fff' : t.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, small && s.small, { backgroundColor: bg, borderColor: t.border, borderWidth: kind === 'ghost' ? 1 : 0, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}
    >
      <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 14 : 16 }}>{label}</Text>
    </Pressable>
  );
}

/** Plain text action, e.g. "Add a past sleep". */
export function Link({ label, onPress, center = true, danger }: { label: string; onPress: () => void; center?: boolean; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} style={{ paddingVertical: 8, alignSelf: center ? 'center' : 'flex-start' }}>
      <Text style={{ color: danger ? t.danger : t.text, fontWeight: '600', textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, small }: { label: string; on?: boolean; onPress: () => void; small?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress} style={[s.chip, small && { paddingVertical: 5, paddingHorizontal: 10 }, { borderColor: on ? t.ink : t.border, backgroundColor: on ? t.ink : t.card }]}>
      <Text style={{ color: on ? t.inkText : t.text, fontWeight: '600', fontSize: small ? 13 : 15 }}>{label}</Text>
    </Pressable>
  );
}

/** Segmented control. */
export function Seg<K extends string>({ options, value, onChange, style }: { options: [K, string][]; value: K; onChange: (k: K) => void; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[{ flexDirection: 'row', backgroundColor: t.soft, borderRadius: 14, padding: 3 }, style]}>
      {options.map(([k, label]) => (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: value === k }} onPress={() => onChange(k)} style={{ flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center', backgroundColor: value === k ? t.card : 'transparent' }}>
          <Text style={{ color: value === k ? t.text : t.sub, fontWeight: value === k ? '700' : '500', fontSize: 14 }} numberOfLines={1}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Field(props: React.ComponentProps<typeof TextInput> & { label?: string }) {
  const t = useTheme();
  const { label, ...rest } = props;
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={{ color: t.sub, fontSize: 13, fontWeight: '600' }}>{label}</Text> : null}
      <TextInput placeholderTextColor={t.sub} {...rest} style={[s.field, { color: t.text, borderColor: t.border, backgroundColor: t.card }, rest.multiline && { minHeight: 90, textAlignVertical: 'top' }, rest.style]} />
    </View>
  );
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>
);

/** Settings-style row: title, value/subtitle, chevron. */
export function ListRow({ title, sub, onPress, right, icon, danger, testID }: { title: string; sub?: string | null; onPress?: () => void; right?: React.ReactNode; icon?: string; danger?: boolean; testID?: string }) {
  const t = useTheme();
  const inner = (
    <>
      {icon ? <Text style={{ fontSize: 20, width: 28, textAlign: 'center' }}>{icon}</Text> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ color: danger ? t.danger : t.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={{ color: t.sub, fontSize: 13, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      {right ?? (onPress ? <Text style={{ color: t.sub, fontSize: 20 }}>›</Text> : null)}
    </>
  );
  if (!onPress) return <View testID={testID} style={[s.row, { borderColor: t.border, backgroundColor: t.card }]}>{inner}</View>;
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.row, { borderColor: t.border, backgroundColor: t.card, opacity: pressed ? 0.75 : 1 }]}>
      {inner}
    </Pressable>
  );
}

export function Toggle({ title, sub, value, onChange, disabled }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <ListRow
      title={title}
      sub={sub}
      onPress={disabled ? undefined : () => onChange(!value)}
      right={
        disabled ? <Text style={{ color: t.sub }}>—</Text> : (
          <View accessibilityRole="switch" accessibilityState={{ checked: value }} style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: value ? t.ink : t.soft, alignItems: value ? 'flex-end' : 'flex-start' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: value ? t.inkText : t.card }} />
          </View>
        )
      }
    />
  );
}

export function Section({ title, children, right }: { title?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      {title ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold size={16}>{title}</T>
          {right}
        </Row>
      ) : null}
      {children}
    </View>
  );
}

/** Full-screen header: ‹ back, title, optional subtitle + right action. */
export function Header({ title, onBack, sub, right }: { title: string; onBack?: () => void; sub?: React.ReactNode; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, marginBottom: 6 }}>
      <Row>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={12} style={{ paddingRight: 6 }}>
            <Text style={{ color: t.text, fontSize: 30, lineHeight: 32 }}>‹</Text>
          </Pressable>
        ) : null}
        <Text style={{ color: t.text, fontSize: 24, fontWeight: '800', flex: 1 }} accessibilityRole="header">{title}</Text>
        {right}
      </Row>
      {sub}
    </View>
  );
}

/** Bottom sheet with grabber, title and Close. */
export function Sheet({ visible, title, onClose, children, sub }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode; sub?: string }) {
  const t = useTheme();
  const k = useKobbi();
  return (
    <Modal visible={visible} transparent animationType={k.settings.reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose}>
          <View style={{ flex: 1, backgroundColor: '#0008' }} />
        </Pressable>
        <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <SafeAreaView edges={['bottom']}>
            <View style={{ alignItems: 'center', paddingTop: 8 }}>
              <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: t.border }} />
            </View>
            <Row style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 4 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>{title}</Text>
                {sub ? <Text style={{ color: t.sub, fontSize: 13 }}>{sub}</Text> : null}
              </View>
              <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10}>
                <Text style={{ color: t.text, fontWeight: '600' }}>Close</Text>
              </Pressable>
            </Row>
            <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 10, gap: 12 }} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </SafeAreaView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Confirmation sheet; resolves via callbacks. */
export function Confirm({ visible, title, body, yes, onYes, onNo, danger }: { visible: boolean; title: string; body?: string; yes: string; onYes: () => void; onNo: () => void; danger?: boolean }) {
  return (
    <Sheet visible={visible} title={title} onClose={onNo}>
      {body ? <T sub>{body}</T> : null}
      <Btn label={yes} kind={danger ? 'danger' : 'primary'} onPress={onYes} />
      <Btn label="Cancel" kind="ghost" onPress={onNo} />
    </Sheet>
  );
}

export function Tile({ icon, label, onPress, sub, disabled, testID }: { icon: string; label: string; onPress: () => void; sub?: string; disabled?: boolean; testID?: string }) {
  const t = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.tile, { backgroundColor: t.card, borderColor: t.border, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
      <Text style={{ fontSize: 26 }}>{icon}</Text>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 13, textAlign: 'center' }}>{label}</Text>
      {sub ? <Text style={{ color: t.sub, fontSize: 11, textAlign: 'center' }}>{sub}</Text> : null}
    </Pressable>
  );
}

export function Stat({ label, value, sub, onPress }: { label: string; value: string; sub?: string; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ flex: 1, backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 18, padding: 12, gap: 2 }}>
      <Text style={{ color: t.sub, fontSize: 12, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: t.text, fontSize: 22, fontWeight: '800' }}>{value}</Text>
      {sub ? <Text style={{ color: t.sub, fontSize: 12 }}>{sub}</Text> : null}
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  return <T sub center style={{ paddingVertical: 14 }}>{text}</T>;
}

/* ---------------- Wheel picker (scroll, snaps to step) ---------------- */
const ITEM = 44;
export function Wheel({ values, value, onChange, fmt = String, width = 110, testID }: { values: number[]; value: number; onChange: (v: number) => void; fmt?: (v: number) => string; width?: number; testID?: string }) {
  const t = useTheme();
  const ref = useRef<any>(null);
  const idx = Math.max(0, values.indexOf(value) >= 0 ? values.indexOf(value) : values.findIndex((v) => v >= value));
  const settle = useRef<any>(null);
  const lastY = useRef(idx * ITEM);
  // programmatic scrolls (mount, value changed from outside) must not be read as the user picking
  const quietUntil = useRef(Date.now() + 600);
  const jump = (y: number) => {
    quietUntil.current = Date.now() + 400;
    ref.current?.scrollTo({ y, animated: false });
  };
  useEffect(() => {
    if (Math.round(lastY.current / ITEM) !== idx) {
      jump(idx * ITEM);
      lastY.current = idx * ITEM;
    }
  }, [idx]);
  useEffect(() => {
    const id = setTimeout(() => jump(idx * ITEM), 30);
    return () => clearTimeout(id);
  }, []);
  const pick = (y: number) => {
    const i = Math.max(0, Math.min(values.length - 1, Math.round(y / ITEM)));
    lastY.current = i * ITEM;
    if (values[i] !== value) onChange(values[i]);
  };
  return (
    <View testID={testID} style={{ height: ITEM * 5, width, overflow: 'hidden' }}>
      <View pointerEvents="none" style={{ position: 'absolute', top: ITEM * 2, left: 4, right: 4, height: ITEM, borderRadius: 12, backgroundColor: t.soft }} />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        snapToInterval={ITEM}
        decelerationRate="fast"
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingVertical: ITEM * 2 }}
        onMomentumScrollEnd={(e) => pick(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          clearTimeout(settle.current);
          settle.current = setTimeout(() => pick(y), 160);
        }}
        onScroll={Platform.OS === 'web' ? (e) => {
          if (Date.now() < quietUntil.current) return;
          const y = e.nativeEvent.contentOffset.y;
          clearTimeout(settle.current);
          settle.current = setTimeout(() => {
            pick(y);
            quietUntil.current = Date.now() + 400;
            ref.current?.scrollTo({ y: Math.round(y / ITEM) * ITEM, animated: true });
          }, 140);
        } : undefined}
      >
        {values.map((v, i) => {
          const d = Math.abs(i - idx);
          return (
            <Pressable key={v} onPress={() => onChange(v)} style={{ height: ITEM, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: d === 0 ? t.text : t.sub, fontSize: d === 0 ? 22 : 17, fontWeight: d === 0 ? '800' : '500', opacity: d > 1 ? 0.5 : 1 }}>{fmt(v)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Bottle-shaped mL picker in 5 mL steps, with fine +/- buttons. */
export function BottlePicker({ label, value, onChange, max = 400, testID }: { label: string; value: number; onChange: (v: number) => void; max?: number; testID?: string }) {
  const t = useTheme();
  const values = useMemo(() => Array.from({ length: max / 5 + 1 }, (_, i) => i * 5), [max]);
  return (
    <View style={{ alignItems: 'center', gap: 6, flex: 1 }}>
      <T sub size={13} bold>{label}</T>
      <View style={{ width: 132, alignItems: 'center' }}>
        <Svg width={132} height={262} style={{ position: 'absolute' }}>
          <Rect x={46} y={2} width={40} height={16} rx={5} fill={t.soft} stroke={t.border} />
          <Path d="M40 18 h52 l8 22 q16 8 16 30 v170 q0 18 -18 18 h-64 q-18 0 -18 -18 v-170 q0 -22 16 -30 z" fill={t.card} stroke={t.border} strokeWidth={2} />
        </Svg>
        <View style={{ marginTop: 32 }}>
          <Wheel testID={testID} values={values} value={Math.round(value / 5) * 5} onChange={onChange} fmt={(v) => `${v} mL`} width={110} />
        </View>
      </View>
      <Row>
        <Chip small label="−1" onPress={() => onChange(Math.max(0, value - 1))} />
        <Chip small label="+1" onPress={() => onChange(Math.min(max * 2, value + 1))} />
      </Row>
      <T sub size={12}>Swipe up or down</T>
    </View>
  );
}

/** Exact mL entry. */
export function MlInput({ label, value, onChange, testID }: { label: string; value: number; onChange: (v: number) => void; testID?: string; max?: number }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 6, flex: 1 }}>
      <T sub size={13} bold>{label}</T>
      <Row style={{ borderWidth: 1, borderColor: t.border, borderRadius: 16, paddingHorizontal: 14, backgroundColor: t.card }}>
        <TextInput
          testID={testID}
          accessibilityLabel={`${label} in mL`}
          keyboardType="number-pad"
          value={value ? String(value) : ''}
          placeholder="0"
          placeholderTextColor={t.sub}
          onChangeText={(x) => onChange(Math.min(2000, Number(x.replace(/\D/g, '')) || 0))}
          style={{ color: t.text, fontSize: 34, fontWeight: '800', minWidth: 80, textAlign: 'center', paddingVertical: 10 }}
        />
        <Text style={{ color: t.sub, fontSize: 18 }}>mL</Text>
      </Row>
      <T sub size={12}>Enter exact amount</T>
    </View>
  );
}

/** Decimal keypad that mirrors a thermometer / scale. */
export function Keypad({ value, onChange, maxLen = 6, decimals = 2 }: { value: string; onChange: (v: string) => void; maxLen?: number; decimals?: number }) {
  const t = useTheme();
  const press = (k: string) => {
    if (k === 'del') return onChange(value.slice(0, -1));
    if (k === '.') {
      if (value.includes('.') || decimals === 0) return;
      return onChange((value || '0') + '.');
    }
    const [, dec] = value.split('.');
    if (dec !== undefined && dec.length >= decimals) return;
    if (value.length >= maxLen) return;
    onChange(value === '0' ? k : value + k);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
      {keys.map((k) => (
        <Pressable key={k} accessibilityRole="button" accessibilityLabel={k === 'del' ? 'Delete' : k} onPress={() => press(k)} style={({ pressed }) => ({ width: '30%', height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.soft : t.card, borderWidth: 1, borderColor: t.border })}>
          <Text style={{ color: t.text, fontSize: k === 'del' ? 15 : 24, fontWeight: '700' }}>{k === 'del' ? 'Delete' : k}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ---------------- Dates ---------------- */
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function fmtWhen(iso: string | Date, withDay = true) {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  if (!withDay) return time;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const day = sameDay(d, now) ? 'Today' : sameDay(d, y) ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  return `${day} · ${time}`;
}
export const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

/** Month grid; renderCell lets callers show totals per day. */
export function MonthGrid({ month, onMonth, selected, onSelect, cell }: { month: Date; onMonth: (d: Date) => void; selected?: Date | null; onSelect: (d: Date) => void; cell?: (d: Date) => string | null }) {
  const t = useTheme();
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const today = new Date();
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable accessibilityLabel="Previous month" hitSlop={10} onPress={() => onMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Text style={{ color: t.text, fontSize: 24 }}>‹</Text></Pressable>
        <T bold>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</T>
        <Pressable accessibilityLabel="Next month" hitSlop={10} onPress={() => onMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Text style={{ color: t.text, fontSize: 24 }}>›</Text></Pressable>
      </Row>
      <View style={{ flexDirection: 'row' }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', color: t.sub, fontSize: 12 }}>{d}</Text>)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={{ width: `${100 / 7}%`, height: 50 }} />;
          const sel = selected && sameDay(d, selected);
          const future = d > today;
          const c = cell?.(d);
          return (
            <Pressable key={i} disabled={future} onPress={() => onSelect(d)} style={{ width: `${100 / 7}%`, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: sel ? t.ink : 'transparent', opacity: future ? 0.35 : 1 }}>
              <Text style={{ color: sel ? t.inkText : t.text, fontWeight: sameDay(d, today) ? '800' : '500' }}>{d.getDate()}</Text>
              {c ? <Text style={{ color: sel ? t.inkText : t.sub, fontSize: 10 }}>{c}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Shared date & time picker sheet. */
export function DateTimeSheet({ visible, value, onClose, onPick, title = 'Date & time', allowFuture }: { visible: boolean; value: Date; onClose: () => void; onPick: (d: Date) => void; title?: string; allowFuture?: boolean }) {
  const [d, setD] = useState(value);
  const [cal, setCal] = useState(false);
  const [month, setMonth] = useState(value);
  useEffect(() => {
    if (visible) {
      setD(value);
      setMonth(value);
      setCal(false);
    }
  }, [visible]);
  const h12 = d.getHours() % 12 || 12;
  const pm = d.getHours() >= 12;
  const set = (h: number, m: number, isPm: boolean) => {
    const n = new Date(d);
    n.setHours((h % 12) + (isPm ? 12 : 0), m, 0, 0);
    setD(n);
  };
  const now = new Date();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const pickDay = (day: Date) => {
    const n = new Date(day);
    n.setHours(d.getHours(), d.getMinutes(), 0, 0);
    setD(n);
  };
  const future = !allowFuture && d.getTime() > Date.now() + 60_000;
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Seg options={[['y', 'Yesterday'], ['t', 'Today'], ['c', 'Calendar']]} value={cal ? 'c' : sameDay(d, now) ? 't' : sameDay(d, yest) ? 'y' : 'c'} onChange={(k) => {
        if (k === 'c') return setCal(true);
        setCal(false);
        pickDay(k === 't' ? now : yest);
      }} />
      {cal ? <MonthGrid month={month} onMonth={setMonth} selected={d} onSelect={(x) => { pickDay(x); setCal(false); }} /> : null}
      <T sub size={13}>Pick a time</T>
      <Row style={{ justifyContent: 'center' }}>
        <Wheel values={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]} value={h12} onChange={(h) => set(h, d.getMinutes(), pm)} fmt={(v) => String(v).padStart(2, '0')} width={80} />
        <Wheel values={Array.from({ length: 60 }, (_, i) => i)} value={d.getMinutes()} onChange={(m) => set(h12, m, pm)} fmt={(v) => String(v).padStart(2, '0')} width={80} />
        <Wheel values={[0, 1]} value={pm ? 1 : 0} onChange={(v) => set(h12, d.getMinutes(), v === 1)} fmt={(v) => (v ? 'pm' : 'am')} width={70} />
      </Row>
      <T center>Selected · {fmtDate(d)}  {d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()}</T>
      {future ? <T sub center size={13}>That time is in the future.</T> : null}
      <Row>
        <Btn label="Cancel" kind="ghost" onPress={onClose} style={{ flex: 1 }} />
        <Btn label="Use time" disabled={future} onPress={() => { onPick(d); onClose(); }} style={{ flex: 1 }} />
      </Row>
    </Sheet>
  );
}

/** "Today · 5:02 pm   Edit time ›" line used at the top of record forms. */
export function WhenLine({ value, onChange, label }: { value: Date; onChange: (d: Date) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListRow title={label ?? fmtWhen(value)} sub={label ? fmtWhen(value) : undefined} onPress={() => setOpen(true)} right={<T sub>Edit time ›</T>} />
      <DateTimeSheet visible={open} value={value} onClose={() => setOpen(false)} onPick={onChange} />
    </>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 10 },
  btn: { paddingVertical: 13, paddingHorizontal: 18, borderRadius: 16, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  small: { minHeight: 38, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  field: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13 },
  tile: { width: '31%', minHeight: 92, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 },
});
