export type EvType = 'feed' | 'pump' | 'sleep' | 'diaper' | 'supplement';

export interface Family {
  id: string;
  baby_name: string;
  baby_birth: string; // YYYY-MM-DD
  invite_code: string;
}

export interface Member {
  id: string;
  family_id: string;
  user_id?: string;
  name: string;
  label: string; // Mama, Dada, Grandma, Nanny...
  role: 'owner' | 'full' | 'view';
  on_duty: boolean;
  color?: string | null;
}

export interface Ev {
  id: string;
  family_id: string;
  member_id: string | null;
  type: EvType;
  // feed: nursing | formula | ebm | combo ; diaper: wet | dirty | both ; supplement: name
  subtype?: string | null;
  ml?: number | null;
  side?: string | null; // L | R | LR
  started_at: string;
  ended_at?: string | null;
  note?: string | null;
}

export interface Settings {
  theme: ThemeKey;
  wakeToFeed: boolean; // newborn override: feed reminders fire even during naps
  remindersOn: boolean;
}

export type ThemeKey = 'oat' | 'sage' | 'lavender' | 'sky' | 'amber';
