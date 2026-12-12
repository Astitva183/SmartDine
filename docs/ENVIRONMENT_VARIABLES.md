# Environment Variables Reference

All environment variables live in **one single `.env` file at the repository root** (`SmartDine/.env`).

- Both the Express backend ([server/src/env.ts](../server/src/env.ts)) and Vite frontend ([client/vite.config.ts](../client/vite.config.ts), via `envDir: '..'`) load from that root `.env` file.
- **Golden Rule:** Only variables prefixed with `VITE_` are bundled into browser JavaScript. Every API key and the Supabase service-role key MUST remain unprefixed so they stay strictly on your Express server.

---

## Complete Variable Reference

| Variable | Read By | Side | Required? | Default / Fallback | Purpose & Where to Obtain |
|---|---|---|---|---|---|
| `DEMO_MODE` | `server/src/env.ts` | Server | Optional | `true` (`"false"` disables Demo Mode) | When `true`, `/api/parse` uses the offline deterministic parser without calling Gemini. Set to `false` when testing live Gemini AI parsing. |
| `PORT` | `server/src/env.ts` | Server | Optional | `3001` | TCP port where the Express API listens (`http://localhost:3001`). Vite's dev proxy forwards `/api/*` here. |
| `STT_PROVIDER` | `server/src/env.ts` | Server | Optional | `sarvam` | Active speech-to-text backend provider (`sarvam` \| `browser` \| `wispr` \| `whisper` \| `other`). |
| `STT_API_KEY` | `server/src/env.ts`, `sarvamService.ts` | Server (Secret) | Required if `STT_PROVIDER=sarvam` | None (Waiter falls back to Browser STT or **Type instead**) | Secret Sarvam API subscription key sent in `api-subscription-key` header. Obtain at [dashboard.sarvam.ai](https://dashboard.sarvam.ai/). |
| `SARVAM_STT_MODEL` | `server/src/env.ts`, `sarvamService.ts` | Server | Optional | `saaras:v4` | Sarvam Speech-to-Text model identifier used by `POST /api/stt`. |
| `LLM_PROVIDER` | `server/src/env.ts` | Server | Optional | `gemini` | AI order parsing provider (`gemini`). |
| `LLM_MODEL` | `server/src/env.ts`, `geminiParser.ts` | Server | Optional | `gemini-3.5-flash-lite` | Gemini model ID called via `generativelanguage.googleapis.com`. |
| `LLM_API_KEY` *(or `GEMINI_API_KEY`)* | `server/src/env.ts`, `geminiParser.ts` | Server (Secret) | Required if `DEMO_MODE=false` | Falls back to Demo parser if `DEMO_MODE=true` | Secret Gemini API key (`x-goog-api-key` header). `loadEnv()` checks `GEMINI_API_KEY` first, then `LLM_API_KEY`. Obtain at [aistudio.google.com/apikey](https://aistudio.google.com/apikey). |
| `SUPABASE_URL` | `server/src/env.ts`, `supabase.ts`, `seed.ts` | Server | **Required** | None | Your Supabase project URL (`https://<ref>.supabase.co`), found in **Supabase → Project Settings → API**. |
| `SUPABASE_SERVICE_ROLE_KEY` | `server/src/env.ts`, `supabase.ts`, `seed.ts` | Server (**Secret**) | **Required** | None | Privileged Supabase `service_role` / `sb_secret_` key used ONLY by Express & `npm run seed` to write rows under RLS. **Never expose to the frontend.** |
| `VITE_SUPABASE_URL` | `client/src/lib/supabase.ts` | Frontend (Public) | **Required** | Connection shows `Offline` / missing config error | Same Supabase project URL (`https://<ref>.supabase.co`), exposed to the React client so it can open Realtime WebSockets. |
| `VITE_SUPABASE_ANON_KEY` | `client/src/lib/supabase.ts` | Frontend (Public) | **Required** | Connection shows `Offline` / missing config error | Publishable `anon` / `sb_publishable_` key safe for browser use because PostgreSQL Row Level Security (RLS) restricts it to read-only (`SELECT`) and Realtime subscriptions. |

---

## Copyable `.env` Template (Placeholders Only)

Create `.env` using `cp .env.example .env`, then fill in your own credentials:

```env
# App & Demo Mode
DEMO_MODE=true
PORT=3001

# Speech-to-Text (sarvam | browser | wispr | whisper | other)
STT_PROVIDER=sarvam
STT_API_KEY=replace_with_sarvam_api_key
SARVAM_STT_MODEL=saaras:v4

# Gemini / LLM Provider (used when DEMO_MODE=false)
LLM_PROVIDER=gemini
LLM_MODEL=gemini-3.5-flash-lite
LLM_API_KEY=replace_with_gemini_api_key

# Supabase Backend Credentials (SECRET — Express server only, never prefix with VITE_)
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=replace_with_supabase_service_role_key

# Supabase Frontend Credentials (publishable anon key only — safe in browser with RLS)
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=replace_with_supabase_anon_key
```

---

## Security Checklist

- `.gitignore` excludes `.env`, `.env.local`, and `.env.*.local`. Always run `git status` before pushing if you create custom `.env.*` files.
- Verified automated check: `npm test` includes a security scan checking both `client/src` and compiled `client/dist/assets/*.js` to ensure `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `LLM_API_KEY`, and `STT_API_KEY` are never bundled into frontend code.
