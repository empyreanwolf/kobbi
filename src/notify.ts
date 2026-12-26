import { useEffect, useEffectEvent } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useKobbi } from './store';
import { activeSleep, ageDays, nextDiaperAt, nextFeedAt, predict } from './reminders';
import { ReminderRule } from './types';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

const REM = 'kobbi-rem-'; // smart reminders; nursing nudges and personal routines are left alone
let chain: Promise<void> = Promise.resolve();

async function cancelReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith(REM)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

/**
 * Re-plans reminders on this phone whenever anything relevant changes. Because we cancel and reschedule
 * on every log, an early log by any caregiver cancels the pending alert.
 * Routing: each rule names its recipient — the on-duty caregiver (default), everyone, or one person.
 */
export function useReminderScheduler() {
  const { ready, user, family, events, members, me, settings } = useKobbi();
  const sig = [
    ready, user?.id, family?.id, family?.baby_name, family?.baby_birth, JSON.stringify(family?.prefs ?? {}), me?.id, members.map((m) => `${m.id}:${m.on_duty}:${m.status}`).join(','),
    settings.remindersOn, settings.wakeToFeed,
    ...['feed', 'diaper', 'sleep', 'pump'].map(type => {
      const e = events.find(row => row.type === type);
      return JSON.stringify([e?.id, e?.started_at, e?.ended_at, e?.ml, e?.subtype]);
    }),
    activeSleep(events)?.id,
    JSON.stringify(events.filter(e => e.type === 'pump' && e.ml).slice(0,6).map(e => e.ml)),
  ].join('|');

  const schedule = useEffectEvent(() => {
    if (Platform.OS === 'web' || !ready) return;
    chain = chain
      .then(async () => {
        await cancelReminders();
        if (!user) {
          const all = await Notifications.getAllScheduledNotificationsAsync();
          await Promise.all(all.filter(n => n.identifier.startsWith('kobbi-routine-')).map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
          return;
        }
        if (!family || !settings.remindersOn || me?.status !== 'active') return;
        const anyOnDuty = members.some((m) => m.status === 'active' && m.on_duty);
        const forMe = (r?: ReminderRule) => {
          const who = r?.recipient ?? 'duty';
          if (who === 'all') return true;
          if (who === 'duty') return !anyOnDuty || me.on_duty;
          return who === me.id;
        };
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) {
          if (!perm.canAskAgain) return;
          const r = await Notifications.requestPermissionsAsync();
          if (!r.granted) return;
        }
        const now = Date.now();
        const plan: { id: string; at: number | null; title: string; body: string }[] = [];
        const feed = nextFeedAt(family, events, settings.wakeToFeed);
        const sleeping = activeSleep(events);
        const override = settings.wakeToFeed && ageDays(family.baby_birth, now) < 30;
        const feedRule = family.prefs?.feed;
        if (forMe(feedRule) && !feed.off && !(sleeping && feedRule?.napDefer !== false && !override && !feed.manual))
          plan.push({ id: 'feed', at: feed.at, title: `${family.baby_name} may be hungry soon 🍼`, body: 'Next milk feed is coming up.' });
        const dia = nextDiaperAt(family, events);
        if (forMe(family.prefs?.diaper) && !dia.off && !sleeping) plan.push({ id: 'diaper', at: dia.at, title: 'Diaper check 🧷', body: `Time to check ${family.baby_name}'s diaper.` });
        if (!anyOnDuty || me.on_duty)
          for (const p of predict(events, family.baby_birth, family.baby_name, settings.wakeToFeed, now)) {
            if (p.key === 'feed' || p.suppressed) continue;
            plan.push({ id: p.key, at: p.at, title: p.title, body: p.body });
          }
        for (const p of plan) {
          if (!p.at || p.at <= now + 5000) continue;
          await Notifications.scheduleNotificationAsync({
            identifier: REM + p.id,
            content: { title: p.title, body: p.body, sound: true },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
          });
        }
      })
      .catch(() => {});
  });
  useEffect(() => { schedule(); }, [sig]);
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
