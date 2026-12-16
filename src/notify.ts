import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useKobbi } from './store';
import { predict } from './reminders';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

const REM = 'kobbi-rem-'; // our smart reminders; anything else (e.g. nursing nudge) is left alone
let chain: Promise<void> = Promise.resolve(); // reschedules run one at a time

async function cancelReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith(REM)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

/**
 * Re-plans smart reminders whenever anything changes. Because we cancel + reschedule on every log,
 * an early log by any caregiver auto-cancels the pending reminder.
 * On-duty routing: only on-duty caregivers' phones schedule alerts (if nobody is on duty, everyone gets them).
 */
export function useReminderScheduler() {
  const { family, events, members, me, settings } = useKobbi();
  // a compact signature of what reminders depend on, so unrelated changes don't reschedule
  const sig = [
    family?.id, family?.baby_birth, me?.id, me?.on_duty, members.map((m) => `${m.id}:${m.on_duty}`).join(','),
    settings.remindersOn, settings.wakeToFeed,
    events.find((e) => e.type === 'feed')?.id, events.find((e) => e.type === 'pump')?.id,
    events.find((e) => e.type === 'sleep')?.id, events.find((e) => e.type === 'sleep')?.ended_at,
  ].join('|');

  useEffect(() => {
    if (Platform.OS === 'web' || !family) return;
    chain = chain
      .then(async () => {
        await cancelReminders();
        if (!settings.remindersOn || !me) return;
        const anyOnDuty = members.some((m) => m.on_duty);
        if (anyOnDuty && !me.on_duty) return; // off-duty parent sleeps undisturbed
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) {
          if (!perm.canAskAgain) return;
          const r = await Notifications.requestPermissionsAsync();
          if (!r.granted) return;
        }
        const now = Date.now();
        for (const p of predict(events, family.baby_birth, family.baby_name, settings.wakeToFeed, now)) {
          if (p.suppressed || p.at <= now + 5000) continue;
          await Notifications.scheduleNotificationAsync({
            identifier: REM + p.key,
            content: { title: p.title, body: p.body, sound: true },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
          });
        }
      })
      .catch(() => {});
  }, [sig]);
}

/** One-off nudge, e.g. nursing side switch. Returns an id to cancel. */
export async function nudgeIn(seconds: number, title: string, body: string) {
  if (Platform.OS === 'web') return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds },
    });
  } catch {
    return null;
  }
}
export async function cancelNudge(id: string | null) {
  if (id && Platform.OS !== 'web') await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}
