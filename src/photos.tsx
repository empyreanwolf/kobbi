import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ImageStyle, Platform, StyleProp, View } from 'react-native';
import { File, Directory, Paths } from 'expo-file-system';
import { sb, uuid } from './store';

/* Family photos.
 * Cloud: uploaded to the private "photos" bucket under <familyId>/…, readable only by family members
 * (storage policies), shown through short-lived signed links.
 * Local-only mode: copied into the app's documents folder so the OS can't clear them from its cache. */

export interface PhotoRef { path?: string; uri?: string }

async function bytesOf(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') return (await fetch(uri)).arrayBuffer();
  return new File(uri).arrayBuffer();
}

export async function savePhoto(localUri: string, familyId: string): Promise<PhotoRef> {
  if (sb) {
    const ext = /\.png$/i.test(localUri) ? 'png' : 'jpg';
    const path = `${familyId}/${uuid()}.${ext}`;
    const { error } = await sb.storage.from('photos').upload(path, await bytesOf(localUri), { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
    if (error) throw error;
    return { path };
  }
  if (Platform.OS === 'web') return { uri: localUri };
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create();
  const dest = new File(dir, `${uuid()}.jpg`);
  new File(localUri).copy(dest);
  return { uri: dest.uri };
}

/** Upload (or overwrite) a file at an exact path in the private bucket. */
export async function uploadAt(path: string, localUri: string) {
  if (!sb) throw new Error('Needs cloud sync');
  const { error } = await sb.storage.from('photos').upload(path, await bytesOf(localUri), { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
}

const cache = new Map<string, { url: string; exp: number }>();

/** Returns something <Image source={{ uri }}> can show for a stored photo (or null while loading). */
export function usePhotoUri(ref?: PhotoRef | null) {
  const key = ref?.path ?? null;
  const [result, setResult] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    async function resolve(path: string) {
      const hit = cache.get(path);
      if (hit && hit.exp > Date.now()) return hit.url;
      const response = await sb?.storage.from('photos').createSignedUrl(path, 6 * 3600);
      const url = response?.data?.signedUrl;
      if (url && alive) cache.set(path, { url, exp: Date.now() + 5 * 3600_000 });
      return url;
    }
    const refresh = () => resolve(key).then(url => {
      if (alive) setResult(url ? { key, url } : null);
    }).catch(() => { if (alive) setResult(null); });
    void refresh();
    const timer = setInterval(refresh, 5 * 3600_000);
    return () => { alive = false; clearInterval(timer); };
  }, [key]);
  return key ? (result?.key === key ? result.url : null) : ref?.uri ?? null;
}

/** Old events stored a bare local uri in data.uri; new ones store data.photo. */
export const photoOf = (data: any): PhotoRef | null => (data?.photo ? data.photo : data?.uri ? { uri: data.uri } : null);

export function PhotoImage({ photo, style }: { photo: PhotoRef | null; style: StyleProp<ImageStyle> }) {
  const uri = usePhotoUri(photo);
  if (!uri) return <View style={[style as any, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator /></View>;
  return <Image source={{ uri }} style={style} />;
}
