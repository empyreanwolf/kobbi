# Kobbi — core tracker (V1 slice)

Expo (SDK 58) React Native app for iPhone + Android. Works **offline/local** out of the box; add Supabase keys for **live family sync**.

## What's in this build
- Onboarding: new baby, or join a family with an invite code
- Nursery: genderless avatars with floating labels, baby state (Zzz / full tummy), **On/Off duty** baton
- One-handed logging: Nursing L/R timer (10-min switch nudge), Bottle (Formula / Breast milk / Combo, **1 ml picker**), Pump (total or L/R), Sleep start/stop, Wet/Dirty, Drops & vitamins (✓ shows who gave it today, prevents double-dosing)
- Post-feed "Did baby fall asleep?" prompt at night; sleep auto-stops when a feed or diaper is logged
- Smart reminders: age-based feed window (shortened after a small bottle), nap sweet-spot from wake windows, pump every 3h. Sent only to on-duty caregivers, quiet during naps (newborn wake-to-feed override), and rescheduled on every log so early logs cancel them
- Live timeline, Today totals (ml by type, sleep, diapers)
- Family: invite code share, owner sets "Can log" / "View only"
- Themes per device: Oat, Sage, Lavender, Sky, **3 AM Midnight Amber**

## Run on your phone (no Mac needed)
1. Install Node 20+ on your PC, then in this folder: `npm install`
2. `npx expo start` → scan the QR with the **Expo Go** app (iPhone camera / Android Expo Go).
   - Note: Expo Go on Android can't schedule notifications; use a dev build (step below) to test reminders.

## Turn on family sync (Supabase, free tier)
1. Create a project at supabase.com
2. SQL Editor → paste and run `supabase/schema.sql`
3. Authentication → Sign In / Providers → enable **Anonymous sign-ins**
4. Copy `.env.example` to `.env` and fill Project URL + anon key (Settings → API)
5. Restart `npx expo start`. Create the family on one phone, share the code, join on the other.

## Build real apps (cloud, no Mac)
`npx eas-cli@latest build --profile preview --platform android` → installable APK.
iOS needs an Apple Developer account ($99/yr): `npx eas-cli@latest build --platform ios`, then TestFlight.

## Known limits / next steps
- Reminders are local notifications. If the on-duty phone is closed and another caregiver logs, that phone's old reminder can still fire → next step: Supabase Edge Function + Expo Push for server-side routing.
- Anonymous accounts are per device; reinstalling loses access (add email/Apple/Google sign-in next).
- iOS doesn't expose Screen Time/Focus data, so "phone downtime sleep" must use Apple Health / app-open gaps instead.
- Not yet: QR invite, avatar wardrobe, quests/badges, affiliate links (rest of V1).

## Auto-update for testers (Windows PC)
Double-click `tools/Start Kobbi.bat` (copy it next to the `kobbi` folder). It clones/pulls this repo, starts Expo with a tunnel, and opens a minimised "Kobbi auto-update" window that runs `git pull` every 60 s. Phones connected through Expo Go reload automatically when new code lands. The version shows under the baby's name and in Settings — bump `src/version.ts` on every push.

## Build 3 (v1.1.0) — full design-doc pass
Run `supabase/migration_002.sql` on existing Supabase projects (new projects: `schema.sql` already includes it).
New: genderless avatar wardrobe, Cozy Quests + Building Bricks + nursery decor + weekly blooms, Memory Scrapbook badges, mood weather + affirmations + low-mood support card, parent sleep estimate (app-activity based, confirm/adjust), contextual tips, quick-button order/hide, large text, Stash Pantry + defrost timer + cheat sheet, WHO growth chart & percentiles, Doctor Visit PDF, Care tab (nearby clinics via Maps, emergency call, red-flag checklist, temperature log), Baby's Firsts, Milestone Photo Studio (frames + badge), Year-One collage, monthly birthday celebration.

## Build 8 (v1.4.0) — review & bug-fix pass
- Illustrated characters (Dada, Mama, Grandma, Baby) in a nursery room scene; "Build my own" still available in Me.
- Logs appear instantly and work offline (queued and synced when back online); full history loads (was capped at 500 events).
- App re-syncs when reopened, so nothing logged by others is missed while the phone slept.
- Nursing timer survives closing the sheet or the app; Discard needs a confirm; no double logs from double taps.
- Smart reminders no longer wipe the nursing side-switch nudge, and no longer duplicate.
- Family photos (Baby's Firsts, monthly portraits) are stored privately in Supabase so everyone in the family sees them.
- Fixes: growth date was UTC (8 h off in SG), grams typed as kg, month-birthdays for babies born on the 29th–31st,
  invalid birth dates, PDF averages for babies under a week old, fever alert for babies under 3 months.

## Email sign-in (Supabase dashboard, one-time)
1. Authentication → URL Configuration → Site URL: `https://kobbi-five.vercel.app`; add the same URL to Redirect URLs.
2. Authentication → Email Templates → **Confirm signup**, **Magic Link** and **Change Email Address**: add the code line `<h2>{{ .Token }}</h2>` so the email shows the 6-digit code the app asks for.
3. For testers outside your Supabase team: Authentication → SMTP Settings → use your own sender (e.g. Resend).

## Developer access (v2.0.4)
- First screen → **Developer quick start**: no login, test family with sample records, every feature on.
- Developer accounts (no login) can use the **real Parent Village**, shared between test phones, and are moderators there.
  Me → Developer tools can switch a phone to a **practice Village** (sample community, this phone only).
- **Before public launch, turn both off:**
  1. `src/config.ts` → `DEV_MODE = false` (hides the buttons and tools).
  2. Supabase SQL editor → `update app_config set value = 'false' where key = 'dev_mode';` (the server stops trusting developer accounts).

## Google & Apple sign-in + Photo backup (v2.1.0)
Built and live; each part switches on once its keys are added. Until then the buttons say "isn't switched on yet".

**Already done:** Supabase table `google_photos` (server-only), Edge Function `gphotos`, app screens
(Continue with Google/Apple, guest "save account with Google/Apple", Me → Photo backup).

**Phone Photos backup (Apple Photos on iPhone / gallery on Android):** works now in the phone app, no keys needed.

**Google (free) — sign-in + Google Photos backup**
1. console.cloud.google.com → new project "Kobbi".
2. APIs & Services → Library → enable **Photos Library API**.
3. OAuth consent screen → External → app name Kobbi, support email → Scopes: add
   `.../auth/photoslibrary.appendonly` → Test users: add your, Regina's and testers' Gmail (up to 100 while in Testing).
4. Credentials → Create OAuth client ID → **Web application** →
   Authorized redirect URI: `https://igenbbbsvlaecpwobldd.supabase.co/auth/v1/callback`.
5. Supabase → Authentication → Sign In / Providers → **Google** → paste Client ID + Secret → Enable.
6. Supabase → Edge Functions → Secrets → add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (same values).
7. Supabase → Authentication → URL Configuration → Redirect URLs: add `https://kobbi-five.vercel.app/**`, `exp://**`, `kobbi://**`.
8. Supabase → Authentication → Sign In / Providers → turn on **Allow manual linking** (lets guests and email users add Google).
- Before public launch Google must verify the app (Photos scope is "sensitive"); testers are fine meanwhile.

**Apple (needs Apple Developer Program, US$99/yr)**
1. developer.apple.com → Identifiers → App ID `com.…kobbi` (your bundle id) → enable **Sign in with Apple**.
2. Create a **Services ID** (for web/Android) with return URL `https://igenbbbsvlaecpwobldd.supabase.co/auth/v1/callback`
   and domain `igenbbbsvlaecpwobldd.supabase.co`.
3. Keys → new key with Sign in with Apple → download the .p8.
4. Supabase → Providers → **Apple** → Client IDs: your bundle id, the Services ID, and `host.exp.Exponent` (for Expo Go);
   Secret: generate from the .p8 (Supabase docs link on that page) → Enable. The secret expires every 6 months.

## Forum & Night Owl live chat (v2.2.0)
- Forum: topics, search, Latest / Most helpful / Unanswered, threaded replies, Helpful votes. Guests can read; posting needs an account.
- Night Owl and approved groups have a live chat room. Night Owl messages clear after 24 hours.
- **Needs `supabase/migration_005_forum_live.sql` run once in Supabase.** Until then: Helpful votes and live chat say they are switching on, and a reply to a reply is posted as a normal reply starting with @alias.

## Baby Studio (v2.4.0)
- Journey → Memories → Baby Studio: scene portraits (backgrounds, costumes, stickers, text, background removal) and first-year posters.
- The editor is one page, `studio/studio.html`, used on web and inside the phone app. After editing it run `npm run studio` to regenerate `src/studioHtml.ts`.
- Background removal runs on the device with MediaPipe (Apache 2.0), served from `public/studio/mp` on the website. No paid AI calls.
- Saved as private family photo events; posters keep their layout so they can be edited again. No database change needed.
