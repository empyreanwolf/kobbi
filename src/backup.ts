import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { sb } from './store';
import { PhotoRef, photoOf } from './photos';
import { GPHOTOS_PENDING, GPHOTOS_SCOPE, markGPhotosPending, oauth } from './social';
import { BackupKind, Ev, Family, Settings } from './types';

/* Backup copies of family photos.
 * - This phone's Photos app (Apple Photos on iPhone, the gallery on Android, which Google Photos can back up),
 *   in an album called "Kobbi".
 * - The person's own Google Photos, through the "gphotos" Edge Function (Google only lets the app add photos
 *   and see the ones it added, so each parent's copy goes to their own library).
 * The family still shares photos through Kobbi; these are extra copies only for the person who turns them on. */

export const phoneBackupSupported = Platform.OS !== 'web';
export const phoneName = Platform.OS === 'ios' ? 'Apple Photos' : Platform.OS === 'android' ? 'phone gallery' : 'phone Photos';
export const KIND_LABEL: Record<BackupKind, string> = {
  portrait: 'Monthly portraits & gallery',
  milestone: 'Milestone photos',
  baby: 'Baby profile photo',
  monitor: 'Baby monitor moments',
};

/* ---------------- this phone's Photos ---------------- */
async function phoneAlbumSave(localUri: string) {
  const ML = await import('expo-media-library');
  const perm = await ML.requestPermissionsAsync(true);
  if (!perm.granted) throw new Error(`Allow Kobbi to add photos to ${phoneName} in your phone settings`);
  try {
    let album = await ML.Album.get('Kobbi').catch(() => null);
    if (album) await ML.Asset.create(localUri, album);
    else {
      const asset = await ML.Asset.create(localUri);
      await ML.Album.create('Kobbi', [asset], false).catch(() => null);
    }
  } catch {
    // older native module (e.g. an older Expo Go): fall back to the classic call
    const legacy = await import('expo-media-library/legacy');
    await legacy.saveToLibraryAsync(localUri);
  }
}

/** A local file for a stored photo (downloads cloud photos into the cache first). */
export async function localFile(ref: PhotoRef, localUri?: string): Promise<string> {
  if (localUri && !/^https?:/i.test(localUri)) return localUri;
  if (ref.uri && !/^https?:/i.test(ref.uri)) return ref.uri;
  if (!ref.path || !sb) throw new Error('Photo not found');
  const { data, error } = await sb.storage.from('photos').createSignedUrl(ref.path, 600);
  if (error || !data?.signedUrl) throw error ?? new Error('Photo not found');
  const dir = new Directory(Paths.cache, 'kobbi-backup');
  if (!dir.exists) dir.create();
  const dest = new File(dir, `${Date.now()}-${ref.path.split('/').pop()}`);
  const f = await File.downloadFileAsync(data.signedUrl, dest, { idempotent: true });
  return f.uri;
}

export async function saveToPhone(ref: PhotoRef, localUri?: string) {
  if (!phoneBackupSupported) throw new Error('Saving to Photos works in the phone app');
  await phoneAlbumSave(await localFile(ref, localUri));
}

/* ---------------- Google Photos ---------------- */
async function gp(action: string, body: Record<string, unknown> = {}) {
  if (!sb) throw new Error('Needs cloud sync');
  const r = await sb.functions.invoke('gphotos', { body: { action, ...body } });
  if (r.error) {
    let msg = r.error.message;
    try {
      const j = await (r.error as any).context?.json?.();
      if (j?.error) msg = j.error;
    } catch {}
    throw new Error(gpWords(msg));
  }
  return r.data as any;
}

function gpWords(m: string) {
  if (/not_configured/.test(m)) return "Google Photos isn't switched on for Kobbi yet (Google keys missing).";
  if (/not_connected/.test(m)) return 'Connect Google Photos first.';
  if (/reconnect/.test(m)) return 'Google access was removed. Connect Google Photos again.';
  if (/Failed to send|FunctionsFetchError|non-2xx/i.test(m)) return "Couldn't reach Google Photos. Check your connection and try again.";
  return m;
}

export interface GStatus { configured: boolean; connected: boolean; connected_at?: string; last_upload?: string; last_error?: string; uploads?: number }
export const googleStatus = (): Promise<GStatus> => gp('status');
export const googleDisconnect = () => gp('disconnect');
export const googleUpload = (path: string, name: string, description: string) => gp('upload', { path, name, description });

async function hasGoogleIdentity() {
  const { data } = await sb!.auth.getUser();
  return !!data.user?.identities?.some((i) => i.provider === 'google');
}

/**
 * Opens Google to allow adding photos. On phones it finishes here; on the web the page leaves for Google
 * and finishGoogleReturn() completes it when the page loads again.
 */
export async function connectGoogle(): Promise<'done' | 'away' | 'cancelled'> {
  await markGPhotosPending(true);
  // an account that already has Google signs in again (same account); others link Google to this account
  const link = !(await hasGoogleIdentity());
  const r = await oauth('google', { link, scopes: GPHOTOS_SCOPE });
  if (Platform.OS === 'web') return 'away';
  await markGPhotosPending(false);
  if (!r.ok) return 'cancelled';
  await gp('connect', { refresh_token: r.providerRefreshToken ?? '' });
  return 'done';
}

/** Web: after coming back from Google, store the permission. Returns true when it connected. */
export async function finishGoogleReturn(): Promise<boolean | null> {
  if (!sb || (await AsyncStorage.getItem(GPHOTOS_PENDING)) !== '1') return null;
  await markGPhotosPending(false);
  const { data } = await sb.auth.getSession();
  const refresh = (data.session as any)?.provider_refresh_token as string | undefined;
  if (!refresh) return false;
  await gp('connect', { refresh_token: refresh });
  return true;
}

/* ---------------- automatic copies ---------------- */
/**
 * Called after a photo is saved in Kobbi. Quietly copies it where this person asked; problems are
 * returned (not thrown) so saving the photo in Kobbi never fails because of a backup.
 */
export async function backupPhoto(s: Settings, ref: PhotoRef | null, kind: BackupKind, name: string, localUri?: string) {
  const problems: string[] = [];
  if (!ref || !s.backupKinds?.includes(kind)) return problems;
  if (s.backupPhone && phoneBackupSupported) await saveToPhone(ref, localUri).catch((e) => problems.push(String(e?.message ?? e)));
  if (s.backupGoogle && ref.path) await googleUpload(ref.path, name, `${KIND_LABEL[kind]} · saved from Kobbi`).catch((e) => problems.push(String(e?.message ?? e)));
  return problems;
}

/** Fire-and-forget copy after saving; mentions the first problem without blocking anything. */
export function autoBackup(k: { settings: Settings; say: (m: string) => void }, ref: PhotoRef | null, kind: BackupKind, name: string, localUri?: string) {
  const s = k.settings;
  if (!ref || (!s.backupPhone && !s.backupGoogle)) return;
  backupPhoto(s, ref, kind, name, localUri).then((p) => {
    if (p.length) setTimeout(() => k.say(`Saved in Kobbi · backup copy didn't go through: ${p[0]}`), 2600);
  });
}

/** Every stored family photo with its kind, newest first (for "Back up existing photos"). */
export function allPhotos(family: Family | null, events: Ev[]): { ref: PhotoRef; kind: BackupKind; name: string }[] {
  const out: { ref: PhotoRef; kind: BackupKind; name: string }[] = [];
  if (family?.baby_photo) out.push({ ref: family.baby_photo as PhotoRef, kind: 'baby', name: `${family.baby_name}-profile.jpg` });
  for (const e of events) {
    const ref = photoOf(e.data);
    if (!ref) continue;
    const day = e.started_at.slice(0, 10);
    if (e.type === 'milestone') out.push({ ref, kind: 'milestone', name: `${day}-${(e.subtype ?? 'milestone').replace(/[^\w -]/g, '')}.jpg` });
    else if (e.type === 'photo') out.push({ ref, kind: e.data?.monitor ? 'monitor' : 'portrait', name: e.data?.studio === 'poster' ? `first-year-poster-${day}.jpg` : e.data?.month ? `month-${String(e.data.month).padStart(2, '0')}.jpg` : `${day}-moment.jpg` });
  }
  return out;
}
