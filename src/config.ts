// Public client config. The publishable key is safe to ship in the app:
// row-level security in supabase/schema.sql protects every family's data.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://igenbbbsvlaecpwobldd.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_SW8tG3oZJt4Y2Fm4MV3B9Q_UmblJ060';

/** Developer mode: one-tap quick start without login, sample data, Village sandbox and dev tools.
 *  Turn off (false) before a public release. */
export const DEV_MODE = __DEV__ || process.env.EXPO_PUBLIC_KOBBI_DEMO === '1';
