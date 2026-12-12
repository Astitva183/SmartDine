# External API & Service Setup Guide

SmartDine Voice separates **core database infrastructure** from **optional cloud AI/voice enhancements**:

| Service | Classification | Without It | Official Portal |
|---|---|---|---|
| **Supabase** (PostgreSQL + Realtime) | **Required for operation** | App shows `Supabase DB: Not Connected`; menu & orders cannot be saved or synced. | [supabase.com](https://supabase.com/docs) |
| **Google Gemini API** | **Optional enhancement** (`DEMO_MODE=true` works without it) | `/api/parse` uses the offline deterministic Demo parser instead of Gemini AI. | [ai.google.dev](https://ai.google.dev/gemini-api/docs) |
| **Sarvam AI (`saaras:v4`)** | **Optional enhancement** | Waiter uses Browser Web Speech fallback, **Type instead**, or **Demo** presets. | [docs.sarvam.ai](https://docs.sarvam.ai) |
| **Browser Web Speech API** | **Built-in fallback** | Requires Chrome/Edge/Safari browser support (`Type instead` works in all browsers). | Built into supported browsers |

---

## 1. Supabase (Required)

### What It Does
- Stores restaurant menu dishes (`menu_items`), kitchen tickets (`tickets`), individual order lines (`ticket_items`), and live audit events (`ticket_events`) in PostgreSQL.
- Broadcasts instant database changes over WebSockets via **Supabase Realtime** so `/waiter` and `/chef` stay synchronized without page refreshes.
- Uses **Row Level Security (RLS)** so browsers can read data safely using the public anon key while all writes pass through your Node.js + Express backend.

### Official Links
- Dashboard: [https://supabase.com/dashboard](https://supabase.com/dashboard)
- API Keys Docs: [https://supabase.com/docs/guides/api/api-keys](https://supabase.com/docs/guides/api/api-keys)
- Row Level Security Docs: [https://supabase.com/docs/guides/database/postgres/row-level-security](https://supabase.com/docs/guides/database/postgres/row-level-security)

### Account & Project Setup
1. Sign up or log in at [https://supabase.com/dashboard](https://supabase.com/dashboard).
2. Click **New project**, select your organization, enter a project name (e.g. `smartdine-voice`), choose a strong database password, select a region close to your users, and click **Create new project**.
3. Wait 1–2 minutes until the project status shows active.

### Generating & Configuring Keys
In your Supabase project, open **Project Settings → API** (or **Settings → API Keys**):
1. Copy **Project URL** (looks like `https://xxxxxxxxxxxx.supabase.co`).
2. Copy the **anon / publishable** key (safe for browser reads under RLS).
3. Reveal and copy the **`service_role` / secret** key (**never share this or expose it in frontend code**).

Add these to your local root `.env` file:
```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_or_secret_key
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_or_publishable_key
```

### Applying Database Schema, RLS & Realtime Publication
1. In the Supabase Dashboard, click **SQL Editor** in the left menu, then click **New query**.
2. Open [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql) in your repository.
3. Copy all 146 lines, paste them into the SQL Editor, and click **Run**.
4. Verify in **Table Editor** that 4 tables exist under schema `public`: `menu_items`, `tickets`, `ticket_items`, `ticket_events`.

This SQL script:
- Grants read (`SELECT`) privileges on all 4 tables to `anon` and `authenticated`, and full privileges to `service_role`.
- Enables **Row Level Security (RLS)** on all 4 tables with explicit `SELECT` read policies (browsers cannot insert/update/delete rows directly).
- Sets `REPLICA IDENTITY FULL` so Realtime updates include full row payloads.
- Registers all 4 tables in the `supabase_realtime` publication.

### Seeding the Menu & Testing Connection
Run from the repository root:
```bash
npm run seed
npm run dev
```
Then open `http://localhost:3001/api/health` (or `http://localhost:5173`). Expected result:
`"supabaseConnected": true` and `"menuCount": 20` (or higher if extra dishes exist).

### Common Errors & Security Rules
- **Error: `Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY`** -> `.env` does not exist at the repo root or those variables are blank.
- **Error: `Supabase health check timed out after 5s`** -> Check your internet connection or local DNS (see [TROUBLESHOOTING.md](TROUBLESHOOTING.md#supabase-timeout--fetch-failed)).
- **Security rule:** Never copy `SUPABASE_SERVICE_ROLE_KEY` into any `VITE_` variable, React component, issue, or screenshot. Never turn off RLS to bypass permission errors—run `001_initial_schema.sql` cleanly instead.

---

## 2. Google Gemini API (Optional in Demo Mode; Required for AI Parsing)

### What It Does
Powers the backend endpoint `POST /api/parse` when `DEMO_MODE=false` ([server/src/llm/geminiParser.ts](../server/src/llm/geminiParser.ts)). Gemini converts messy English, Hindi, Kannada, and code-mixed waiter transcripts into structured JSON order operations grounded against the live Supabase menu.

### Official Links
- Get Key: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Gemini API Docs: [https://ai.google.dev/gemini-api/docs](https://ai.google.dev/gemini-api/docs)

### Account & Key Setup
1. Sign in at [https://aistudio.google.com/](https://aistudio.google.com/) with your Google account.
2. Open **[aistudio.google.com/apikey](https://aistudio.google.com/apikey)** and click **Create API key** (selecting or creating a Google Cloud project if prompted).
3. Copy the generated key into your root `.env` file (server-side only):
   ```env
   DEMO_MODE=false
   LLM_PROVIDER=gemini
   LLM_MODEL=gemini-3.5-flash-lite
   LLM_API_KEY=your_gemini_api_key
   ```
   *(The backend reads either `GEMINI_API_KEY` or `LLM_API_KEY`; see [server/src/env.ts](../server/src/env.ts). Use `LLM_API_KEY` to match `.env.example`.)*

### Testing & Verification
Start the app (`npm run dev`), open `/waiter`, tap **Type instead**, and parse `"Two masala dosa, one no onion"`. Check the terminal running `[server]`—zero `UPSTREAM_AUTH` or `MISSING_KEY` errors should appear. You can also run:
```bash
npm run test:accuracy
```

### Fallbacks & Common Errors
- **Fallback:** Setting `DEMO_MODE=true` routes `/api/parse` through the deterministic offline parser ([server/src/llm/demoParser.ts](../server/src/llm/demoParser.ts)) with zero API calls.
- **`HTTP 401` / `403` (`UPSTREAM_AUTH`):** Invalid or restricted key in `.env`. Regenerate key in AI Studio.
- **`HTTP 429` (`UPSTREAM_RATE_LIMIT`):** Free-tier requests-per-minute quota temporarily reached; wait ~30 seconds before sending more requests.
- **`HTTP 503` / Transient error:** Express automatically retries once after `600ms`; if upstream outage persists, switch `.env` `DEMO_MODE=true` temporarily and restart `npm run dev`.
- **Security:** `x-goog-api-key` is sent strictly from Express; never exposed to React or console logs.

---

## 3. Sarvam AI `saaras:v4` (Optional — Speech-to-Text)

### What It Does
Powers primary voice recording transcription when the Waiter taps the microphone ([server/src/stt/sarvamService.ts](../server/src/stt/sarvamService.ts)). Audio recorded in the browser (`audio/webm`, `ogg`, `mp4`, or `wav`, max `29s` / `10 MB`) is uploaded to Express `POST /api/stt`, which calls `POST https://api.sarvam.ai/speech-to-text` with model `saaras:v4`, `mode=codemix`, and up to 50 live dish keyterms from `menu_items`.

### Official Links
- Developer Dashboard: [https://dashboard.sarvam.ai/](https://dashboard.sarvam.ai/)
- Official Documentation: [https://docs.sarvam.ai/](https://docs.sarvam.ai/)

### Account & Key Setup
1. Sign up / sign in at [https://dashboard.sarvam.ai/](https://dashboard.sarvam.ai/).
2. Generate an API subscription key in your dashboard.
3. Configure root `.env` (backend only):
   ```env
   STT_PROVIDER=sarvam
   STT_API_KEY=your_sarvam_api_subscription_key
   SARVAM_STT_MODEL=saaras:v4
   ```

### Testing & Verification
1. Ensure `npm run test:live` passes (`Live Sarvam Saaras v4 /api/stt` verifies valid silent WAV audio and corrupt-file rejection cleanly).
2. In the browser at `http://localhost:5173/waiter`, allow microphone permission, tap the hero mic button, speak `"Two masala dosa, one less spicy"`, tap stop, verify the audio waveform reacts, and verify your reviewed transcript appears in **Review & Edit Transcript**.

### Fallbacks & Common Errors
- **1-Tap Browser STT Fallback:** Tap the `Sarvam v4` pill in the Transcript box on `/waiter` (or click **Use Browser STT** on any network/auth error banner) to switch to browser speech recognition.
- **`HTTP 401` / `403` (`UPSTREAM_AUTH`):** Verify `STT_API_KEY` in `.env` has no extra quotes or spaces and matches an active Sarvam subscription.
- **`HTTP 400` (`INVALID_AUDIO` / `RECORDING_TOO_SHORT`):** Tap mic, speak for at least 1 full second, then tap stop.
- **Security:** Authentication uses the server-side `api-subscription-key` header only; Express strips key patterns (`sk_...`) from upstream error details before returning errors to the browser.

---

## 4. Browser Web Speech API & Alternative Provider Slot

- **Browser Web Speech Fallback ([client/src/speech/browserSpeech.ts](../client/src/speech/browserSpeech.ts)):** Runs natively in Chromium/Chrome/Edge/Safari using `SpeechRecognition` / `webkitSpeechRecognition` with language hint `en-IN` (when Auto code-mix is selected), `hi-IN`, or `kn-IN`. No API key required; needs browser internet connectivity to its built-in speech service.
- **Alternative STT Slot ([client/src/speech/wisprStub.ts](../client/src/speech/wisprStub.ts)):** Contains a clearly documented placeholder (`WisprStubProvider`) if you choose to integrate Wispr Flow or Whisper later behind `STT_PROVIDER` and `STT_API_KEY` in Express.
