# Troubleshooting Guide

Use this guide when something does not connect, install, build, or transcribe as expected.

---

## 1. Installation & Build Problems

### `command not found: node` or `npm`
- **Cause:** Node.js is not installed or not on your shell `PATH`.
- **Fix:** Install Node.js 20+ (LTS recommended) from [nodejs.org](https://nodejs.org/en/download), close your terminal completely, reopen it, and confirm `node -v` and `npm -v`.

### TypeScript fails with errors mentioning `@smartdine/shared`
- **Cause:** The `server` and `client` workspaces import compiled TypeScript declarations from `shared/dist/`.
- **Fix:** Build the shared workspace before running individual workspace commands:
  ```bash
  npm run build
  npm run typecheck
  ```

---

## 2. Supabase Database & Seed Errors

### Error: `Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env`
- **Cause:** Either `.env` does not exist at the repository root (only `.env.example` exists), or `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are empty.
- **Fix:**
  1. Run `cp .env.example .env` (or `copy .env.example .env` on Windows).
  2. Paste your Project URL and `service_role` secret key from Supabase **Project Settings → API**.
  3. Restart `npm run dev` so Express reloads `.env`.

### Error: `Supabase health check timed out after 5s` or `TypeError: fetch failed`
- **Cause:** The Express server could not reach your `*.supabase.co` URL. Common causes:
  1. Incorrect/typo `SUPABASE_URL` (must start with `https://` and have no trailing slash).
  2. Supabase project is **paused** (free-tier projects pause after 7 days of inactivity—open Supabase Dashboard to unpause).
  3. Local network/ISP DNS blocking or firewall blocking outbound HTTPS port 443 to Supabase (try switching DNS to `1.1.1.1` / `8.8.8.8` or testing another network).

### Dashboard shows `Supabase DB: Connected` but `Menu Items: 0`
- **Cause:** Either the SQL migration was not run yet, or the seed script was not executed.
- **Fix:**
  1. Run the contents of [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql) in the Supabase **SQL Editor**.
  2. Run `npm run seed` from the root folder.
  3. Reload `http://localhost:5173`.

### Error on `Waiter` or `Chef` sync: permission denied or `RLS` failure
- **Cause:** Either `SUPABASE_SERVICE_ROLE_KEY` was accidentally given the public `anon` key on the backend, or `001_initial_schema.sql` policies/grants were not applied.
- **Fix:**
  1. Verify `SUPABASE_SERVICE_ROLE_KEY` holds your **secret/service_role** key (NOT the `anon` key).
  2. Verify `VITE_SUPABASE_ANON_KEY` holds the **anon/publishable** key.
  3. Re-run [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql) cleanly—do **not** disable RLS.

---

## 3. Realtime Waiter ↔ Chef Synchronization Issues

### Tickets appear after refreshing, but do not appear live
- **Cause:** One or more tables are not in Supabase's `supabase_realtime` publication, or `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are missing in `.env`.
- **Fix:**
  1. Check `Realtime Key: Configured` on `http://localhost:5173`.
  2. Open Supabase **Database → Publications → `supabase_realtime`** (or re-run lines 123–146 of [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql)) and confirm `menu_items`, `tickets`, `ticket_items`, and `ticket_events` are all included.
  3. Hard-refresh both `/waiter` and `/chef` after editing `VITE_*` variables (Vite injects `VITE_*` values at dev-server startup/build time).

---

## 4. Microphone & Speech-to-Text Errors

### Error: `Voice / Action Error — Microphone access was blocked` (`NotAllowedError`)
- **Cause:** You previously denied microphone permission in the browser for `localhost`.
- **Fix:** Click the **lock / site settings icon** to the left of `http://localhost:5173` in Chrome/Edge/Safari, change **Microphone** to **Allow**, and reload the page.

### Error: `Requires HTTPS or http://localhost` (`SecurityError`)
- **Cause:** Browsers block `navigator.mediaDevices.getUserMedia()` on insecure `http://` LAN IP addresses (e.g. `http://192.168.x.x:5173`).
- **Fix:** Open Waiter on `http://localhost:5173`, serve over HTTPS when testing on phones over Wi-Fi, or use **Type instead**.

### Error: `No microphone device was found` (`NotFoundError`) or `NotReadableError`
- **Cause:** No audio input device is plugged in/enabled, or another app (Zoom, Meet, OBS) holds exclusive access to the mic.
- **Fix:** Check OS Sound Input settings, close apps holding the microphone, or use **Type instead**.

### Error: `Sarvam authentication failed (HTTP 401 / 403)`
- **Cause:** `STT_API_KEY` in `.env` is missing, expired, or mistyped.
- **Fix:** Copy a valid subscription key from [dashboard.sarvam.ai](https://dashboard.sarvam.ai/) into `STT_API_KEY=` in `.env` and restart `npm run dev`. In the meantime, click **Use Browser STT** in the error banner or use **Type instead**.

### Error: `Recording was too short` / `No speech detected`
- **Cause:** Recording lasted `< 350ms` or captured only silence.
- **Fix:** Tap the microphone button, wait briefly, speak your order clearly for at least 1–2 seconds (watching the waveform bars move), then tap stop.

---

## 5. Gemini AI Order Parsing Errors

### Error: `Gemini authentication failed (HTTP 401)` or `MISSING_KEY`
- **Cause:** `DEMO_MODE=false` is set, but `LLM_API_KEY` (or `GEMINI_API_KEY`) is missing or invalid.
- **Fix:** Add a valid key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) to `.env`, **or** set `DEMO_MODE=true` to use the offline Demo Mode parser. Restart `npm run dev`.

### Error: `Gemini rate limit reached (HTTP 429)` or `High demand (HTTP 503)`
- **Cause:** Free-tier Gemini API rate limit (requests per minute) exceeded or temporary Google model congestion.
- **Fix:** Wait 15–30 seconds and retry. Express automatically retries once on transient `5xx` errors. For offline demos with zero API limits, switch `DEMO_MODE=true` in `.env`.

---

## 6. Runtime Port / Proxy Errors

### Error: `EADDRINUSE: address already in use :::3001`
- **Cause:** Another process or old terminal tab is already running on port `3001`.
- **Fix:** Stop the earlier terminal (`Ctrl + C`), or change `PORT=3002` in `.env` (note: [client/vite.config.ts](../client/vite.config.ts) proxies `/api` to `http://localhost:3001` by default, so closing the stale `:3001` process is preferred).

### Error: Frontend shows `Request failed with status 500 / 502` or cannot reach `/api/health`
- **Cause:** The Express server on port `3001` is not running (for example if only Vite was started).
- **Fix:** Always start both together from the root directory using:
  ```bash
  npm run dev
  ```
