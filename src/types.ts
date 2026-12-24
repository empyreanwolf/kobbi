export type EvType =
  | 'feed' | 'pump' | 'sleep' | 'diaper' | 'supplement'
  | 'growth' | 'mood' | 'psleep' | 'milestone' | 'photo' | 'stash' | 'duty' | 'quest' | 'temp' | 'solid' | 'note';

export interface ReminderRule {
  off?: boolean;
  at?: string | null; // ISO time of a manually set next reminder
  snoozeUntil?: string | null;
  recipient?: 'duty' | 'all' | string; // member id
  napDefer?: boolean; // defer during naps unless wake-to-feed override
  earlyCancel?: boolean; // a matching early log cancels the pending alert
  everyH?: number; // diaper check interval
}

export interface FamilyPrefs {
  feed?: ReminderRule;
  diaper?: ReminderRule;
  allergens?: string[];
}

export interface Family {
  id: string;
  baby_name: string;
  baby_birth: string; // YYYY-MM-DD
  baby_sex?: 'male' | 'female' | null;
  invite_code: string;
  prefs?: FamilyPrefs | null;
  baby_photo?: { path?: string; uri?: string } | null;
  birth_weight?: number | null;
  birth_length?: number | null;
}

export interface Member {
  id: string;
  family_id: string;
  user_id?: string;
  name: string;
  label: string; // Mama, Dada, Grandma, Nanny...
  role: 'owner' | 'full' | 'view';
  status?: 'active' | 'pending' | 'declined';
  expires_at?: string | null;
  camera?: boolean;
  on_duty: boolean;
  color?: string | null;
  avatar?: AvatarCfg | null;
  created_at?: string;
}

export interface AvatarCfg {
  style?: 'art' | 'custom';
  art?: ArtKey | null;
  skin: string;
  hair: 'bun' | 'fade' | 'curls' | 'long' | 'short' | 'bald';
  hairColor: string;
  facial: 'none' | 'stubble' | 'mustache' | 'beard';
  glasses: boolean;
  outfit: 'hoodie' | 'flannel' | 'wrap' | 'pajamas' | 'babywrap';
  outfitColor: string;
  shoes?: string; // shoe colour
}

export interface Ev {
  id: string;
  family_id: string;
  member_id: string | null;
  type: EvType;
  // feed: nursing | formula | ebm | combo ; diaper: wet | dirty | both | dry ; supplement: name
  subtype?: string | null;
  ml?: number | null;
  side?: string | null; // L | R | LR
  started_at: string;
  ended_at?: string | null;
  note?: string | null;
  data?: any;
}

export interface Handover {
  id: string;
  family_id: string;
  from_member: string | null;
  to_member: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  note?: string | null;
  created_at: string;
  responded_at?: string | null;
}

export type Shortcut = 'feed' | 'diaper' | 'pump' | 'nursing' | 'sleep' | 'temp' | 'drops' | 'solids' | 'weight' | 'length' | 'note';

export interface Settings {
  theme: ThemeKey; // day palette
  night: 'auto' | 'day' | 'night'; // auto = follow schedule
  nightFrom: number; // hour
  nightTo: number;
  contrast: boolean;
  reduceMotion: boolean;
  largeText: boolean;
  shortcuts: Shortcut[]; // 3 home shortcuts
  wakeToFeed: boolean;
  remindersOn: boolean;
  stashOn: boolean;
  monitorOn: boolean;
  questsOn: boolean;
  pumpInMore: boolean;
  solidsOn: boolean;
  lockPrivate: boolean;
  emergency: string;
  readAt: number; // notifications read up to (ms)
  dismissedTips: string[];
  /** Look of the welcome and sign-in screens. */
  entryLook: 'purple' | 'kobbi';
  /** Backup copies of Kobbi photos: this phone's Photos app, and the person's own Google Photos. */
  backupPhone: boolean;
  backupGoogle: boolean;
  backupKinds: BackupKind[];
}

export type ArtKey = 'dada' | 'mama' | 'grandma';
export type ThemeKey = 'oat' | 'sage' | 'lavender' | 'sky' | 'amber';

export type BackupKind = 'portrait' | 'milestone' | 'baby' | 'monitor';
