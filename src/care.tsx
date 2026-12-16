import React, { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { useKobbi } from './store';
import { Btn, Card, Chip, Row, T, useTheme } from './ui';
import { contextualTips, lowStreak } from './wellbeing';
import { shareDoctorPdf, shortCareText } from './export';
import { ClinicFinder } from './clinics';
import { ageDays, fmtTime } from './reminders';

export const RED_FLAGS = [
  'Under 3 months old with a temperature of 38 °C (100.4 °F) or higher',
  'Struggling to breathe, grunting, ribs pulling in, or blue/grey lips',
  'Very sleepy, floppy, hard to wake, or crying in an unusual way',
  'Far fewer wet diapers, dry mouth, no tears or a sunken soft spot',
  'Refusing several feeds in a row, or repeated forceful / green vomiting',
  'A seizure, or a rash that does not fade when you press a glass on it',
  'Skin or eyes getting more yellow, especially in the first weeks',
];

/* Verified local postpartum resources go here before launch (see doubts list). */
export const SUPPORT_RESOURCES: { name: string; phone?: string; url?: string }[] = [];

export function CareScreen() {
  const k = useKobbi();
  const t = useTheme();
  const { family, events, settings, canLog, addEvent, meId } = k;
  const [temp, setTemp] = useState(37.0);
  const [checked, setChecked] = useState<number[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  if (!family) return null;
  const ageD = ageDays(family.baby_birth);
  const tips = contextualTips(events, family.baby_birth);
  const low = lowStreak(events, meId);
  const lastTemp = events.find((e) => e.type === 'temp');

  const fever = lastTemp && Date.now() - new Date(lastTemp.started_at).getTime() < 12 * 3600_000 && Number(lastTemp.data?.c) >= 38;
  const logTemp = async () => {
    if (savedAt && Date.now() - savedAt < 3000) return; // double-tap guard
    setSavedAt(Date.now());
    await addEvent({ type: 'temp', started_at: new Date().toISOString(), data: { c: temp } });
  };

  return (
    <View style={{ gap: 14 }}>
      <T size={24} bold>Care & clinics</T>

      <ClinicFinder emergency={settings.emergency} />
      <Btn kind="ghost" label="Share baby summary (feeds, diapers, temps)" onPress={() => Share.share({ message: shortCareText(family, events) })} />

      <Card>
        <T sub size={12} bold>RED-FLAG CHECKLIST</T>
        <T sub size={12}>Tick anything you notice. Any tick → call your doctor now. If it feels like an emergency, call {settings.emergency}.</T>
        {RED_FLAGS.map((f, i) => (
          <Row key={i} style={{ alignItems: 'flex-start' }}>
            <Chip label={checked.includes(i) ? '✓' : ' '} on={checked.includes(i)} onPress={() => setChecked(checked.includes(i) ? checked.filter((x) => x !== i) : [...checked, i])} />
            <T size={14} style={{ flex: 1 }}>{f}</T>
          </Row>
        ))}
        {checked.length > 0 && (
          <Card style={{ borderColor: '#C0563F', borderWidth: 2 }}>
            <T bold>Please get your baby seen by a doctor now.</T>
            <T sub size={13}>Go to a children's emergency (list at the top of this page) or call your doctor. If your baby is struggling to breathe, can't be woken, or has a seizure, call {settings.emergency}.</T>
            <Btn kind="danger" label={`📞 Call ${settings.emergency} (emergency)`} onPress={() => Linking.openURL(`tel:${settings.emergency}`)} />
          </Card>
        )}
      </Card>

      {canLog && (
        <Card>
          <T sub size={12} bold>TEMPERATURE</T>
          <Row style={{ justifyContent: 'center' }}>
            <Btn kind="ghost" label="−0.1" onPress={() => setTemp(Math.max(34, Math.round((temp - 0.1) * 10) / 10))} />
            <T size={30} bold>{temp.toFixed(1)} °C</T>
            <Btn kind="ghost" label="+0.1" onPress={() => setTemp(Math.min(43, Math.round((temp + 0.1) * 10) / 10))} />
          </Row>
          <Btn label={savedAt && Date.now() - savedAt < 3000 ? '✓ Logged' : 'Log temperature'} onPress={logTemp} />
          {lastTemp && <T sub size={12}>Last: {lastTemp.data?.c} °C at {fmtTime(lastTemp.started_at)}</T>}
          {fever && (
            <Card style={{ borderColor: '#C0563F', borderWidth: 2 }}>
              <T bold>🌡️ {lastTemp!.data?.c} °C is a fever.</T>
              <T sub size={13}>{ageD < 90
                ? `${family.baby_name} is under 3 months old — a fever this young needs a doctor's check right away. Go to a children's emergency now.`
                : 'Watch for the red flags below. See a doctor if the fever lasts, your baby seems very unwell, or you are worried.'}</T>
            </Card>
          )}
        </Card>
      )}

      <Card>
        <T sub size={12} bold>DOCTOR VISIT</T>
        <Btn label="📄 Share Doctor Visit Summary (PDF)" onPress={() => shareDoctorPdf(family, events)} />
        <T sub size={12}>Growth percentiles, daily ml, sleep hours and diaper counts from the last 7 days.</T>
      </Card>

      {tips.length > 0 && (
        <Card>
          <T sub size={12} bold>RIGHT NOW</T>
          {tips.map((x) => (
            <View key={x.key} style={{ gap: 2 }}>
              <T bold>{x.icon} {x.title}</T>
              <T sub size={13}>{x.body}</T>
            </View>
          ))}
        </Card>
      )}

      {low >= 3 && (
        <Card style={{ borderColor: t.accent, borderWidth: 2 }}>
          <T bold>💛 You've had a few heavy days</T>
          <T sub size={13}>Feeling low for days in a row after a baby is common, and support helps. Talk to your partner, a friend or your doctor. If you ever feel unsafe, call {settings.emergency}.</T>
          {SUPPORT_RESOURCES.map((r) => (
            <Btn key={r.name} kind="ghost" label={`${r.name}${r.phone ? ` · ${r.phone}` : ''}`} onPress={() => Linking.openURL(r.phone ? `tel:${r.phone}` : r.url!)} />
          ))}
        </Card>
      )}
      <T sub size={11}>General information only, not medical advice.</T>
    </View>
  );
}
