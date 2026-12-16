export type EvType =
  | 'feed' | 'pump' | 'sleep' | 'diaper' | 'supplement'
  | 'growth' | 'mood' | 'psleep' | 'milestone' | 'photo' | 'stash' | 'duty' | 'quest' | 'temp';

export interface Family {
  id: string;
  baby_name: string;
  baby_birth: string; // YYYY-MM-DD
  baby_sex?: 'male' | 'female' | null;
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
  avatar?: AvatarCfg | null;
}

export interface AvatarCfg {
  style?: 'art' | 'custom'; // 'art' = illustrated character (default when one exists for the label)
  art?: ArtKey | null; // which illustrated character; defaults from the label
  skin: string;
  hair: 'bun' | 'fade' | 'curls' | 'long' | 'short' | 'bald';
  hairColor: string;
  facial: 'none' | 'stubble' | 'mustache' | 'beard';
  glasses: boolean;
  outfit: 'hoodie' | 'flannel' | 'wrap' | 'pajamas' | 'babywrap';
  outfitColor: string;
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
  data?: any;
}

export interface Settings {
  theme: ThemeKey;
  wakeToFeed: boolean; // newborn override: feed reminders fire even during naps
  remindersOn: boolean;
  stashOn: boolean; // opt-in, hidden by default
  largeText: boolean;
  hidden: string[]; // quick actions hidden by this user
  order: string[]; // quick action order
  emergency: string; // local emergency number
  hiddenModules: string[]; // tabs/cards this user hid
}

export type ArtKey = 'dada' | 'mama' | 'grandma';
export type ThemeKey = 'oat' | 'sage' | 'lavender' | 'sky' | 'amber';
