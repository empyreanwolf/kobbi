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

/**
 * Re-plans local reminders on every change. Because we cancel + reschedule whenever
 * any caregiver logs, an early log auto-cancels the pending reminder.
 * On-duty routing: only the device(s) of on-duty caregivers schedule alerts
 * (if nobody is on duty, everyone gets them).
 */
export function useReminderScheduler() {
  const { family, events, members, me, settings } = useKobbi();
  useEffect(() => {
    if (Platform.OS === 'web' || !family) return;
    let cancelled = false;
    (async () => {
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (!settings.remindersOn || !me) return;
      const anyOnDuty = members.some((m) => m.on_duty);
      if (anyOnDuty && !me.on_duty) return; // off-duty parent sleeps undisturbed
      const perm = await Notifications.getPermissionsAsync();
      if (!perm.granted) {
        const r = await Notifications.requestPermissionsAsync();
        if (!r.granted) return;
      }
      const now = Date.now();
      for (const p of predict(events, family.baby_birth, family.baby_name, settings.wakeToFeed, now)) {
        if (cancelled || p.suppressed || p.at <= now + 5000) continue;
        await Notifications.scheduleNotificationAsync({
          content: { title: p.title, body: p.body },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
        });
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [family?.id, events, members, me?.on_duty, settings.remindersOn, settings.wakeToFeed]);
}

/** One-off nudge, e.g. nursing side switch. Returns an id to cancel. */
export async function nudgeIn(seconds: number, title: string, body: string) {
  if (Platform.OS === 'web') return null;
  return Notifications.scheduleNotificationAsync({
    content: { title, body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds },
  });
}
export async function cancelNudge(id: string | null) {
  if (id && Platform.OS !== 'web') await Notifications.cancelScheduledNotificationAsync(id);
}
