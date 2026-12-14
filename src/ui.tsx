import React, { useEffect, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { THEMES, Theme } from './theme';
import { useKobbi } from './store';

export const useTheme = (): Theme => THEMES[useKobbi().settings.theme];

/** Re-render every `ms` so timers/relative times stay fresh. */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.border }, style]}>{children}</View>;
}

export function T({ children, sub, size = 15, bold, center, style }: { children: React.ReactNode; sub?: boolean; size?: number; bold?: boolean; center?: boolean; style?: any }) {
  const t = useTheme();
  const big = useKobbi().settings.largeText;
  return (
    <Text style={[{ color: sub ? (big ? t.text : t.sub) : t.text, fontSize: big ? Math.round(size * 1.18) : size, fontWeight: bold ? '700' : '400', textAlign: center ? 'center' : 'left' }, style]}>
      {children}
    </Text>
  );
}

export function Btn({ label, onPress, kind = 'primary', disabled, style, big }: { label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle>; big?: boolean }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'danger' ? (t.dark ? '#3A1405' : '#E9837A') : 'transparent';
  const fg = kind === 'primary' ? t.accentText : kind === 'danger' ? (t.dark ? t.text : '#fff') : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, big && s.big, { backgroundColor: bg, borderColor: t.border, borderWidth: kind === 'ghost' ? 1 : 0, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}
    >
      <Text style={{ color: fg, fontWeight: '700', fontSize: big ? 18 : 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={[s.chip, { borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accent : t.card }]}>
      <Text style={{ color: on ? t.accentText : t.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: React.ComponentProps<typeof TextInput>) {
  const t = useTheme();
  return <TextInput placeholderTextColor={t.sub} {...props} style={[s.field, { color: t.text, borderColor: t.border, backgroundColor: t.card }, props.style]} />;
}

/** Soft, genderless avatar: rounded head + floating label. */
export function Avatar({ label, color, size = 56, badge, dim }: { label: string; color?: string | null; size?: number; badge?: string; dim?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', opacity: dim ? 0.55 : 1 }}>
      <View style={[s.label, { backgroundColor: t.card, borderColor: t.border }]}>
        <Text style={{ color: t.text, fontSize: 11, fontWeight: '700' }}>{label}</Text>
      </View>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.dark ? '#3A2210' : color ?? '#ddd', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', gap: size / 6, marginTop: -size / 10 }}>
          <View style={[s.eye, { width: size / 12, height: size / 12, backgroundColor: t.dark ? t.text : '#3B2E25' }]} />
          <View style={[s.eye, { width: size / 12, height: size / 12, backgroundColor: t.dark ? t.text : '#3B2E25' }]} />
        </View>
        <View style={{ width: size / 5, height: size / 10, borderBottomLeftRadius: size, borderBottomRightRadius: size, backgroundColor: t.dark ? t.text : '#3B2E25', marginTop: size / 12, opacity: 0.8 }} />
      </View>
      {badge ? <Text style={{ fontSize: 16, marginTop: 2 }}>{badge}</Text> : null}
    </View>
  );
}

/** 1 ml precision picker with presets. */
export function MlPicker({ value, onChange, max = 600, presets = [30, 60, 90, 120] }: { value: number; onChange: (v: number) => void; max?: number; presets?: number[] }) {
  const t = useTheme();
  const clamp = (v: number) => Math.max(0, Math.min(max * 3, Math.round(v)));
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {[-10, -1].map((d) => (
          <Pressable key={d} onPress={() => onChange(clamp(value + d))} style={[s.step, { borderColor: t.border, backgroundColor: t.card }]}>
            <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>{d}</Text>
          </Pressable>
        ))}
        <TextInput
          keyboardType="number-pad"
          value={String(value)}
          onChangeText={(x) => onChange(clamp(Number(x.replace(/\D/g, '')) || 0))}
          style={{ color: t.text, fontSize: 34, fontWeight: '800', minWidth: 90, textAlign: 'center' }}
        />
        <Text style={{ color: t.sub, fontSize: 16, marginLeft: -6 }}>ml</Text>
        {[1, 10].map((d) => (
          <Pressable key={d} onPress={() => onChange(clamp(value + d))} style={[s.step, { borderColor: t.border, backgroundColor: t.card }]}>
            <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>+{d}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
        {presets.map((p) => (
          <Chip key={p} label={`${p} ml`} on={value === p} onPress={() => onChange(p)} />
        ))}
      </View>
    </View>
  );
}

/** "When" adjuster: now / 5 / 15 / 30 min ago. Returns minutes ago. */
export function WhenPicker({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
      {[0, 5, 15, 30, 60].map((m) => (
        <Chip key={m} label={m === 0 ? 'Now' : `${m}m ago`} on={value === m} onPress={() => onChange(m)} />
      ))}
    </View>
  );
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>
);

const s = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 10 },
  btn: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 16, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  big: { minHeight: 60, borderRadius: 20 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  field: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  label: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, marginBottom: 4 },
  eye: { borderRadius: 99 },
  step: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
