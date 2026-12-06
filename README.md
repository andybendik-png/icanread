# 📚 LæseHelt · ReadQuest

A 100 % free, gamified read-aloud tracker for kids (English 🇬🇧 / Danish 🇩🇰).
Kids pick their hero, read out loud to a levitating 3D spell-tome, and earn XP, ranks, streaks and parent-set rewards.
Parents get an email per session, then review the recording on a silence-highlighted waveform
with a transcript and approve or adjust the credited minutes. Everything recalculates deterministically.

**Runs immediately with no keys** (Local Dev Mode: everything in the browser). Add free Supabase,
Groq and Resend keys when you want cloud sync, real transcription and email.

---

## ⚡ Quick start (Local Dev Mode, 30 seconds)

```bash
npm install
npm run dev
```

Open http://localhost:5173. Create a parent account, set a PIN, add a reader, record.
A 🧪 *Local Dev Mode* badge shows you're running fully offline in IndexedDB with a
simulated transcript. The parent email is rendered under **Parent → Email preview**.

---

## 🌐 Hosting without running anything locally

**GitHub Pages** (free for public repos): `.github/workflows/deploy-pages.yml` builds and deploys on every push.
1. Repo **Settings → General → Danger zone**: make the repository public (private Pages needs a paid GitHub plan).
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Actions** tab → *Deploy to GitHub Pages* → *Run workflow*. The app appears at `https://<user>.github.io/<repo>/`.
4. Optional: add `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` as repository secrets to switch from Local Dev Mode to cloud sync.

**Vercel** (works with a private repo): vercel.com → *Add New Project* → import the repo → *Deploy*. `vercel.json` already handles SPA routing.

## 📱 Install as an app (PWA)
The app is a full PWA: manifest, icons and a Workbox service worker that precaches the whole app shell (3D engine and
fonts included), so it opens and records offline after the first visit. Chrome/Edge/Android show an **Install app**
button on the hero picker; on iPhone/iPad use **Share → Add to Home Screen** (the button explains this).

## ☁️ 5-minute free cloud setup

All services below have free tiers that don't require a credit card (as of writing; check each
provider's current terms).

### 1. Supabase (auth, Postgres, storage, edge function)
1. Create a project at https://supabase.com.
2. **SQL Editor** → paste and run [`supabase/migrations/20261206000000_init.sql`](supabase/migrations/20261206000000_init.sql),
   then [`20261207000000_kid_theme.sql`](supabase/migrations/20261207000000_kid_theme.sql) (or `supabase link && supabase db push`). This creates the tables, RLS, guard triggers, PIN functions and the private `reading-audio` bucket.
3. **Authentication → URL Configuration**: set *Site URL* to your app URL.
   (Optional: turn off *Confirm email* for the fastest testing.)
4. **Project Settings → API**: copy the URL and the `anon` key into `.env`:
   ```bash
   cp .env.example .env   # then fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
   ```

### 2. Groq (free Whisper transcription)
Create a key at https://console.groq.com/keys.

### 3. Resend (free email)
Create a key at https://resend.com/api-keys. Without a verified domain, Resend's test sender
(`onboarding@resend.dev`) can only deliver to **your own Resend account email**. Verify a domain to email other parents.

### 4. Deploy the edge function and secrets
```bash
npx supabase login
npx supabase link --project-ref <your-ref>
npx supabase secrets set GROQ_API_KEY=gsk_... RESEND_API_KEY=re_... \
  EMAIL_FROM="ReadQuest <onboarding@resend.dev>" APP_URL=https://your-app.pages.dev
npx supabase functions deploy process-session
```

### 5. Host the frontend (Cloudflare Pages or Vercel Hobby)
- Build command `npm run build`, output directory `dist`.
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build environment variables.
- SPA routing is preconfigured (`public/_redirects` for Cloudflare, `vercel.json` for Vercel).

---

## 🧱 Architecture

```
React 19 + Vite + TS ── screens ──► useKidData() ──► domain/ledger.ts (pure, deterministic)
        │                                  │
        │                       DataRepository (interface)
        │                    ┌─────────────┴──────────────┐
        │             LocalRepository              SupabaseRepository
        │          (IndexedDB, simulated          (Auth · Postgres+RLS ·
        │           Whisper + email preview)       Storage · Edge Function)
        │
        ├─ audio/Recorder ── MediaRecorder 24 kbps (Opus/WebM, AAC/MP4 on iOS)
        │        │            + Web Audio RMS → VadTracker (speech vs. silence)
        │        └─ 4 s chunks + 2 s state checkpoints → IndexedDB (crash-safe drafts)
        ├─ audio/SyncQueue ── durable outbox → upload → retry w/ backoff + on `online`
        └─ three/GLRoot ───── ONE WebGL canvas; every 3D slot is a drei <View>
```

```
src/
  domain/        types.ts · ledger.ts (XP/level/streak/reward math) · ledger.test.ts
  data/          repository.ts (contract) · localRepo.ts · supabaseRepo.ts · idb.ts · simulate.ts
  audio/         recorder.ts · vad.ts (+ test) · syncQueue.ts
  three/         GLRoot.tsx (single canvas) · Tome.tsx (levitating tome + energy core) · Effects.tsx (trophy, burst) · sprites.ts
  theme/         palette.ts (per-theme 3D colours, level tiers, useDocumentTheme)
  state/         AppContext.tsx · useKidData.ts
  screens/       AuthScreen · Onboarding · ProfilePicker · kid/{KidDashboard,RecordStudio,Celebrate}
                 parent/{ParentLayout,ReviewQueue,ReviewPlayer,KidsAdmin,RewardsAdmin,Settings,Outbox}
  components/    ui.tsx (tactile buttons, PIN pad, ring, theme picker, rank badge…) · icons.tsx (custom SVG set) · Waveform.tsx
  i18n/          en.json · da.json (UI, toasts, 20 level titles)
  styles/        tokens.css · base.css · components.css · screens.css (hand-written)
supabase/
  migrations/    schema + RLS + guard triggers + PIN RPCs + storage policies
  functions/     process-session (Groq Whisper → Resend email → audio pruning) · _shared/emailTemplate.ts
  tests/         Postgres security test suite (47 assertions)
```

### Themes & the Tome
Every kid has a `theme` (`boy` · Cyber Forge, `girl` · Starlight Realm, `explorer` · Emerald Quest), set by the
parent in the reader editor and switchable by the kid from the dashboard (a cosmetic-only RPC, `set_kid_theme`, no PIN).
The theme is applied as `data-kid-theme` on `<html>` (or a single tile), which swaps all CSS tokens in `tokens.css`.
The 3D Tome reads the same palette from `theme/palette.ts`:

| Level | Tome evolution |
|---|---|
| 1–3 | one orbit ring, 3 crystals, calm particles |
| 4–7 | dual counter-rotating rings, 6 crystals, more particles |
| 8+  | golden halo, 9 crystals, fast particle storm |

While recording, the book opens wider and the core, rings and particles pulse with live mic amplitude.
Without WebGL (or with `?nogl`), a CSS-only Tome with the same silhouette is shown.

### Deterministic ledger (no drift)
Nothing is ever incremented. Every number is recomputed from raw rows by pure functions in
`src/domain/ledger.ts`. Approve, adjust or delete a session in any order and you get the exact same result.

| Rule | Value |
|---|---|
| Credited minutes | reviewed → `credited_minutes`; pending → `floor(active_speech/60)` in *provisional* mode, `0` in *strict* mode |
| XP | 10 / credited minute · 50 / finished book · 10 / parent bonus star · streak bonus `min(streakDay, 7) × 5` per goal-met day |
| Levels | 20 levels, threshold `60 × (L−1) × L` XP (L20 = 22,800 XP), fun EN/DA titles |
| Streak | consecutive calendar days with credited minutes ≥ daily goal; today never breaks it until it's over |
| Streak freeze | earned every 7th consecutive day (max 2); automatically covers one missed day |
| Rewards | count **approved** minutes/books only, from the reward's creation. `active↔unlocked` is derived; `claimed`/`fulfilled` are sticky |

The `kids.xp/level/streak` columns are only a cache for emails and listings. The UI always reads the ledger.

### Security model
- One Supabase user = one parent. Kids use the parent's device in **kid mode** by default.
- Parent actions need a **server-side unlock**: `unlock_parent(pin)` checks a bcrypt hash inside
  Postgres and opens a 15-minute window. 5 wrong PINs lock out for 5 minutes. Entering the profile picker re-locks.
- Postgres enforces kid mode (RLS + guard triggers), not just the UI:
  - no deletes of sessions, books, rewards, kids or audio
  - new sessions are forced to `pending` with 0 credit
  - books can only go `reading → finished`; rewards can only be claimed
  - `pin_hash` is not readable or writable by clients (column grants)
  - audio is private; reading or creating signed URLs requires an active unlock
- Run the suite yourself (any local Postgres ≥ 15):
  ```bash
  PGHOST=localhost PGUSER=postgres ./supabase/tests/run.sh
  ```

### Offline-first recording
- The audio is written to IndexedDB every 4 s while recording, and the timer/VAD state every 2 s.
  A reload, a locked iPad or a killed tab leaves a draft that the dashboard offers to recover.
- **Finish** saves to a durable outbox *first*, then uploads in the background. The badge goes
  `Saving… → Waiting for Wi-Fi → Uploading… → Uploaded`. Uploads retry with exponential backoff, on
  `online`, on tab focus, and on app start. The session id is created on the device, so every
  step is idempotent.
- Pending sessions count toward provisional credit immediately, even offline.

### Voice activity detection
Live RMS from an `AnalyserNode` against an adaptive noise floor. Gaps under 1.5 s (breaths, page
turns) count as reading. Longer gaps become `silence_segments`. A 2 Hz loudness envelope is
stored with each session, so the parent waveform draws instantly without decoding the audio.

---

## ✅ Scripts

| Command | What |
|---|---|
| `npm run dev` | dev server |
| `npm run build` | typecheck + production build |
| `npm test` | ledger + VAD unit tests |
| `./supabase/tests/run.sh` | database security tests |

## 💸 Free-tier notes
- **Supabase free**: 1 GB storage ≈ 95 hours of 24 kbps audio. Use **Settings → Storage saver**
  to delete raw audio after N days (transcripts, stats and minutes are kept). Free projects pause
  after a period of inactivity.
- **Groq**: free-tier rate limits apply (see console.groq.com/settings/limits). The function backs off and retries on 429.
- **Resend free**: limited monthly/daily send volume, which is plenty for one family.

## ⚠️ Known limitations
- Historical streaks use the kid's *current* daily goal (goal history isn't stored).
- Recorded and active durations are measured on the device. A tech-savvy kid with devtools could
  inflate them. That's why parents review, and why the database clamps credited minutes to recorded time.
- Reward claiming in kid mode is checked by the UI's ledger. The database only enforces the
  `active/unlocked → claimed` transition, and the parent still marks a reward as given.
