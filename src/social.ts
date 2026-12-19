import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { APP_WEB_URL, sb } from './store';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

/* Sign in with Google / Apple through Supabase Auth.
 * Web: a normal redirect; the session is read from the URL when the page comes back.
 * Phone: the sign-in page opens in an in-app browser and returns to the app's own link.
 * Apple on iPhone uses the built-in Apple sheet (no browser). */

export type Provider = 'google' | 'apple';
export const GPHOTOS_SCOPE = 'https://www.googleapis.com/auth/photoslibrary.appendonly';
/** Set while we wait to come back from Google with Photos permission. */
export const GPHOTOS_PENDING = 'kobbi:gphotos-pending:v1';

WebBrowser.maybeCompleteAuthSession();

const returnUrl = () => (Platform.OS === 'web' ? (typeof window !== 'undefined' ? window.location.origin : APP_WEB_URL) : Linking.createURL('auth'));

/** Tokens from the link the sign-in page sends back to (#access_token=… or ?error=…). */
function tokensFrom(url: string) {
  const out: Record<string, string> = {};
  const part = url.includes('#') ? url.split('#')[1] : url.split('?')[1] ?? '';
  for (const kv of part.split('&')) {
    const [k, v] = kv.split('=');
    if (k) out[decodeURIComponent(k)] = decodeURIComponent((v ?? '').replace(/\+/g, ' '));
  }
  return out;
}

/** Asks Supabase whether a sign-in provider is switched on, so nobody lands on a raw error page. */
export async function providerEnabled(p: Provider) {
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const j = await r.json();
    return !!j?.external?.[p];
  } catch {
    return true; // offline or unknown: let the real call report the problem
  }
}

export interface OAuthResult { ok: boolean; cancelled?: boolean; providerRefreshToken?: string }

/** Friendly words for set-up problems (a provider that isn't switched on yet, a cancelled sheet). */
export function socialError(e: any, provider: Provider) {
  const m = String(e?.message ?? e ?? '');
  const name = provider === 'google' ? 'Google' : 'Apple';
  if (/not enabled|unsupported provider|provider is not/i.test(m)) return `${name} sign-in isn't switched on yet. Use email for now.`;
  if (/manual linking/i.test(m)) return `Linking ${name} isn't switched on yet. Use email for now.`;
  if (/already linked|identity_already_exists|already.*(registered|exists)/i.test(m)) return `That ${name} account already belongs to another Kobbi account. Log out and sign in with ${name} instead.`;
  if (/redirect/i.test(m)) return `${name} sign-in can't return to the app yet (redirect link not allowed in Supabase).`;
  return m || `${name} sign-in didn't finish.`;
}

/**
 * Opens Google or Apple sign-in. link=true adds it to the current account (guests keep their family);
 * extra scopes (Google Photos) ask for a refresh token so backups keep working.
 */
export async function oauth(provider: Provider, opts: { link?: boolean; scopes?: string } = {}): Promise<OAuthResult> {
  if (!sb) throw new Error('Needs cloud sync');
  if (!(await providerEnabled(provider))) throw new Error('provider is not enabled');
  const options: any = { redirectTo: returnUrl(), skipBrowserRedirect: Platform.OS !== 'web' };
  if (opts.scopes) {
    options.scopes = opts.scopes;
    options.queryParams = { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' };
  }
  const r = opts.link ? await sb.auth.linkIdentity({ provider, options }) : await sb.auth.signInWithOAuth({ provider, options });
  if (r.error) throw r.error;
  if (Platform.OS === 'web') return { ok: true }; // the page now leaves for the provider and comes back
  const url = (r.data as any)?.url as string | undefined;
  if (!url) throw new Error('No sign-in page');
  const res = await WebBrowser.openAuthSessionAsync(url, options.redirectTo);
  if (res.type !== 'success') return { ok: false, cancelled: true };
  const t = tokensFrom(res.url);
  if (t.error || t.error_description) throw new Error(t.error_description || t.error);
  if (!t.access_token || !t.refresh_token) throw new Error('Sign-in did not return a session');
  const s = await sb.auth.setSession({ access_token: t.access_token, refresh_token: t.refresh_token });
  if (s.error) throw s.error;
  return { ok: true, providerRefreshToken: t.provider_refresh_token };
}

/** Apple's own sign-in sheet (iPhone only). Returns false when it isn't available on this device. */
export async function appleNativeAvailable() {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function appleNative(link = false): Promise<OAuthResult> {
  if (!sb) throw new Error('Needs cloud sync');
  if (!(await providerEnabled('apple'))) throw new Error('provider is not enabled');
  const raw = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  let cred: AppleAuthentication.AppleAuthenticationCredential;
  try {
    cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return { ok: false, cancelled: true };
    throw e;
  }
  if (!cred.identityToken) throw new Error('Apple did not return a sign-in token');
  const creds = { provider: 'apple' as const, token: cred.identityToken, nonce: raw };
  const r = link ? await sb.auth.linkIdentity(creds) : await sb.auth.signInWithIdToken(creds);
  if (r.error) throw r.error;
  return { ok: true };
}

/** Sign in (or link) with Apple: the native sheet on iPhone, the web page elsewhere. */
export async function apple(link = false) {
  return (await appleNativeAvailable()) ? appleNative(link) : oauth('apple', { link });
}

/** Remember that we're waiting for Google Photos permission (the web page reloads on return). */
export const markGPhotosPending = (on: boolean) => (on ? AsyncStorage.setItem(GPHOTOS_PENDING, '1') : AsyncStorage.removeItem(GPHOTOS_PENDING));
