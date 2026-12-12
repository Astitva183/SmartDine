# SmartDine Voice

**Voice-first order taking for waiters, paired in real time with a charcoal kitchen display.**

> *"We don't replace the waiter. We make what they say reach the kitchen intact."*

**SmartDine Voice** helps busy Indian restaurants eliminate dropped modifiers, misheard table edits, and paper-ticket delays. Waiters speak naturally in English, Hindi, Kannada, or code-mixed phrases on a mobile phone; the app transcribes their voice, parses dishes and dietary rules against the live menu, flags ambiguity before kitchen errors happen, and syncs approved Kitchen Order Tickets (KOTs) instantaneously to the chef's screen.

Unlike traditional manual POS tapping — or customer-facing QR self-ordering apps — SmartDine keeps the **human waiter** in full control on the dining floor while turning messy real-world speech into reliable kitchen operations.

---

## Key Features (Verified in Current Build)

- **Mobile-First Waiter POS (`/waiter`):**
  - **Voice + Text Ordering:** Tap-to-speak microphone with real-time Web Audio frequency waveform (`VoiceWaveform`), recording timer (`29s` auto-stop within Sarvam's REST limit), editable transcript review box before AI parsing, **Type instead** keyboard input, and an interactive **Demo** utterance lab.
  - **Quick Menu Browser:** Searchable, category-filtered 20-dish menu viewer (`Namma Darshini`) with live in-order `+`/`−` steppers and real-time out-of-stock locks.
  - **Multilingual Code-Mixed Speech:** Primary speech recognition via **Sarvam AI `saaras:v4`** (`codemix` mode biased with live menu dish keyterms, supporting auto code-mix plus explicit `en-IN`, `hi-IN`, and `kn-IN` hints), with 1-tap **Browser Web Speech API** fallback.
  - **AI Order Parsing & Safety Guardrails:** **Gemini (`gemini-3.5-flash-lite`)** converts spoken orders into structured operations with strict server-side validation against `menu_items`:
    - Resolves self-corrections (*"ek plain dosa, no wait, two plain dosa"* -> `2× Plain Dosa`).
    - Splits quantities with differing modifiers (*"two masala dosa, one no onion"* -> two separate lines).
    - Keeps protected dietary modifiers (`no onion`, `no garlic`, `no egg`, `no nuts`, `no dairy`, `jain`, `vegan`, `allergy`) flagged with shield icons.
    - Asks spoken + tappable clarification cards for ambiguous dishes (*"two dosa"*) or vague/missing quantities (*"some idli"*), rather than guessing.
    - Refuses to invent dishes (`unknown` banner) or silently add unavailable items (`unavailable` banner, showing alternatives only when requested).
    - Flags unsupported non-dietary modifiers separately (`Save as Special Note (ask chef)`).
  - **Live Post-Send Editing & "Already Started" Protection:** Waiters can add, modify, or remove items on already-sent orders (by voice/table prefix such as *"Table six, add one tea"* or via `+` / `−` / trash controls). Tickets increment `revision` and display **NEW**, **CHANGED**, and **REMOVED** markers. Editing or removing an item the chef already started (`preparing`) prompts `"Chef has already started <Dish>. Ask the chef or keep it?"` and logs an `already_started` kitchen alert upon confirmation.
  - **Live Kitchen Feedback:** Waiter phones receive live status badges (`Got it`, `Already started`, `Ready`, `Can't do`), toast notifications, chimes, and vibration.

- **Landscape Chef Kitchen Display (`/chef`):**
  - **Kitchen Command Header & Filters:** Live counts and 1-tap filter tabs (**All Active**, **Pending**, **Preparing**, **Ready**, **Updated**), oldest-first ticket ordering, and audible chimes (with mute toggle).
  - **High-Contrast KOT Cards:** Very large table numbers and quantities (`tabular-nums`), color- + text-coded urgency timers (neutral -> amber at `5 min` -> red at `10 min`, configured in [shared/src/config.ts](shared/src/config.ts)), prominent Brick Red modifier chips, and protected dietary relay locks requiring explicit **Got it** / **Can't do** acknowledgement before preparing.
  - **Removed & Updated Markers:** Highlighted `NEW`, `CHANGED`, and struck-through `REMOVED` items until explicitly acknowledged.
  - **"Can't do" & Global Menu Sync:** Tapping **Can't do** alerts the waiter immediately and reveals **Also mark unavailable for everyone**, syncing out-of-stock status across the **Menu** tab and waiter phones in real time.
  - **Print Kitchen Ticket:** Built-in print preview modal and `@media print` CSS formatted for 80mm thermal KOT printers (with `Esc` close, revision notices, `[NEW]`/`[CHANGED]` markers, and `[DIETARY]` highlights).

- **Offline Resilience & Demo Mode:**
  - Setting `DEMO_MODE=true` switches `/api/parse` to the built-in deterministic rule-based parser ([server/src/llm/demoParser.ts](server/src/llm/demoParser.ts)) so you can test order parsing with **Type instead** or **Demo** presets without a Gemini or Sarvam API key. *(Note: Supabase is still required for menu storage, order persistence, and real-time sync.)*

---

## Screenshots & Visual Status

Rendered browser screenshots have not been bundled in this repository yet because a headless Chromium/Playwright binary was not available in the headless Linux build environment used for final verification. Once you start the app locally (`npm run dev`), you can capture and inspect all three screens directly:
- `/` — System Overview & Launcher (`Waiter POS` + `Chef KDS` + live Supabase status)
- `/waiter` — Mobile Waiter Order & Voice Interface (recommended viewport: `390×844`)
- `/chef` — Landscape Chef KDS & Menu Availability Tab

---

## Technology Stack

| Technology | Plain-English Purpose in SmartDine Voice |
|---|---|
| **React 19 + TypeScript + Vite** | Builds the interactive browser screens (`Waiter` phone app, `Chef` kitchen display, `/` overview) with fast local reloading (`http://localhost:5173`). |
| **Tailwind CSS v4 + Motion (`motion/react`)** | Styles the SmartDine design system (Charcoal, Espresso, Terracotta, Warm Cream, Brick Red, Sage Green) and subtle UI animations with reduced-motion support. |
| **Node.js + Express 4** | Runs the secure backend API server (`http://localhost:3001`) that holds private API keys, talks to Sarvam & Gemini, validates every order against the menu, and writes to Supabase. |
| **Shared Workspace (`@smartdine/shared`)** | Holds shared TypeScript types, Zod validation schemas, and shared constants (like timer thresholds and protected dietary keywords) used by both client and server. |
| **Supabase PostgreSQL** | Cloud PostgreSQL database storing `menu_items`, `tickets`, `ticket_items`, and `ticket_events`, protected with Row Level Security (RLS). |
| **Supabase Realtime** | Streams live database changes (`postgres_changes` WebSockets) so Waiter and Chef screens update automatically without refreshing. |
| **Google Gemini API (`gemini-3.5-flash-lite`)** | Interprets natural English, Hindi, and Kannada spoken orders into validated JSON order actions on the backend. |
| **Sarvam AI (`saaras:v4`)** | Converts Indian-accented & code-mixed restaurant speech recordings into text (`POST https://api.sarvam.ai/speech-to-text`, `codemix` mode). |
| **Browser Web Speech API** | Built-in browser speech fallback (`SpeechRecognition`) and spoken clarification prompt playback (`speechSynthesis`). |
| **Node Native Test Runner + `tsx`** | Runs unit, Express API/workflow, React SSR component, live Supabase/Sarvam integration, and 34-case parser accuracy tests (`tests/`). |

---

## System Architecture

```mermaid
flowchart LR
    Waiter["Waiter Mobile UI (/waiter)<br/>Mic / Audio Waveform / Type Instead"] -->|1. Audio upload POST /api/stt| Express["Express Backend (:3001)"]
    Waiter -.->|Fallback STT if Sarvam off/offline| WebSpeech["Browser SpeechRecognition"]
    WebSpeech -.->|Transcript| Waiter

    Express -->|2. Audio + Menu Keyterms| Sarvam["Sarvam AI REST API (saaras:v4)"]
    Sarvam -->|3. Code-mixed Transcript| Express
    Express -->|4. Return Transcript for Review| Waiter

    Waiter -->|5. Confirm Parse POST /api/parse| Express
    Express -->|6a. If DEMO_MODE=false| Gemini["Google Gemini API (gemini-3.5-flash-lite)"]
    Express -.->|6b. If DEMO_MODE=true| Demo["Built-in Demo Parser"]
    Gemini --> Validate["Zod Schema + Menu Grounding Validator"]
    Demo --> Validate
    Validate -->|7. Operations / Questions / Unavailable| Waiter

    Waiter -->|8. Submit / Edit Ticket| Express
    Express -->|9. Privileged Service-Role Write| SupabaseDB[("Supabase PostgreSQL<br/>(RLS Enabled)")]

    Chef["Chef KDS UI (/chef)"] -->|10. Status / Menu Toggle| Express
    SupabaseDB -->|11. postgres_changes WebSockets| Realtime["Supabase Realtime (Anon Key Read-Only)"]
    Realtime -->|Instant Sync| Waiter
    Realtime -->|Instant Sync| Chef
```

---

## Step-by-Step Beginner Installation Guide

Follow these steps in order. Every command below runs inside a terminal window (**Command Prompt / PowerShell** on Windows, **Terminal** on macOS/Linux).

### Step 1: Check Prerequisites

Before downloading the code, make sure your computer has **Git**, **Node.js** (**v20 or newer**; tested on **Node v26.13.1**), **npm**, a code editor (such as VS Code), and an internet connection.

Run these two commands in your terminal to check your versions:

```bash
git --version
node -v
npm -v
```

- What these do: They print the installed versions of Git, Node.js, and npm (the package manager that installs JavaScript libraries).
- **If a command is "not found":**
  - **Windows / macOS:** Download the **LTS** installer from [nodejs.org](https://nodejs.org/en/download) (which includes `npm`) and Git from [git-scm.com/downloads](https://git-scm.com/downloads), then close and reopen your terminal.
  - **Ubuntu / Debian Linux:** Install Git with `sudo apt update && sudo apt install -y git` and install Node.js 20+ via [nodejs.org](https://nodejs.org/en/download) or a Node version manager such as Volta/nvm.

---

### Step 2: Download the Project

Choose a folder on your computer and download the repository:

```bash
git clone https://github.com/Astitva183/SmartDine.git
cd SmartDine
```

- `git clone ...` downloads a copy of the project files into a new folder called `SmartDine`.
- `cd SmartDine` moves your terminal inside that project folder so subsequent commands run in the right place.

---

### Step 3: Install Dependencies

Run the workspace install command from inside the `SmartDine` root folder:

```bash
npm install
```

- What this does: Reads `package.json` and downloads all required packages for all three workspaces (`shared/`, `server/`, and `client/`) into `node_modules/`.
- Wait until it finishes without errors (you may need an active internet connection for ~30–60 seconds).

---

### Step 4: Create Your `.env` Configuration File

SmartDine Voice keeps API keys and database passwords out of source code by storing them in a hidden local file called `.env` (which `.gitignore` prevents from ever being uploaded to GitHub).

Create `.env` from the provided template:

- **macOS / Linux / Git Bash:**
  ```bash
  cp .env.example .env
  ```
- **Windows Command Prompt:**
  ```cmd
  copy .env.example .env
  ```

Open `.env` in your code editor. Leave all values blank for now—you will fill them in over Steps 5–7 below. For the full list of variables, what each one does, and which side reads it, see **[docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md)**.

```env
DEMO_MODE=true
PORT=3001

STT_PROVIDER=sarvam
STT_API_KEY=
SARVAM_STT_MODEL=saaras:v4

LLM_PROVIDER=gemini
LLM_MODEL=gemini-3.5-flash-lite
LLM_API_KEY=

SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

> **Security Rule:** Never put `SUPABASE_SERVICE_ROLE_KEY`, `LLM_API_KEY`, `GEMINI_API_KEY`, or `STT_API_KEY` into any `VITE_...` variable or frontend file. Anything starting with `VITE_` is sent to every user's web browser.

---

### Step 5: Set Up Supabase (Database & Live Sync — Required)

Supabase provides both the **PostgreSQL database** (menus, orders, audit events) and **Realtime** (instant Waiter ↔ Chef synchronization).

For detailed screenshots-free instructions on creating your account and keys, see **[docs/API_SETUP.md#1-supabase-required](docs/API_SETUP.md#1-supabase-required)**. Summary of exact steps:

1. Create a free project at [supabase.com](https://supabase.com) and wait ~2 minutes for provisioning.
2. Open **Project Settings → API** (or **API Keys**) and copy three values into `.env`:
   - Your **Project URL** -> paste into BOTH `SUPABASE_URL=` and `VITE_SUPABASE_URL=`
   - Your **`anon` / publishable public key** -> paste into `VITE_SUPABASE_ANON_KEY=`
   - Your **`service_role` / secret server key** -> paste ONLY into `SUPABASE_SERVICE_ROLE_KEY=`
3. Open **SQL Editor** in the left sidebar of Supabase and click **New query**.
4. Open [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) in your code editor, copy its **entire contents**, paste into the Supabase SQL Editor, and click **Run**.
   - This creates the 4 tables (`menu_items`, `tickets`, `ticket_items`, `ticket_events`), enables **Row Level Security (RLS)** (so browsers can read safely with the anon key while only Express can write), and adds all 4 tables to the `supabase_realtime` publication.
5. Verify tables exist under **Table Editor** in Supabase, then run the menu seeder from your terminal:
   ```bash
   npm run seed
   ```
   - What this does: Runs [server/src/db/seed.ts](server/src/db/seed.ts) to insert all 20 canonical dishes from [data/seed_menu.json](data/seed_menu.json) into `menu_items` (expected output: `Seeded 20 menu_items from data/seed_menu.json into Supabase PostgreSQL.`).

---

### Step 6: Set Up Google Gemini API (AI Order Parsing — Optional in Demo Mode)

- **If you only want to test with Demo Mode first:** Leave `DEMO_MODE=true` and `LLM_API_KEY=` blank. You can skip this step and come back later!
- **For real natural-language & Kannada/Hindi/English AI parsing:**
  1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in with a Google account.
  2. Click **Create API key**, copy the key, and paste it into `LLM_API_KEY=` in `.env`.
  3. Change `DEMO_MODE=false` in `.env` and keep `LLM_PROVIDER=gemini` and `LLM_MODEL=gemini-3.5-flash-lite`.

Full guide: **[docs/API_SETUP.md#2-google-gemini-api-optional-in-demo-mode-required-for-ai-parsing](docs/API_SETUP.md#2-google-gemini-api-optional-in-demo-mode-required-for-ai-parsing)**.

---

### Step 7: Set Up Sarvam AI (Indian Multilingual Speech — Optional)

- **If you want to type orders or use Browser Web Speech fallback:** Leave `STT_API_KEY=` empty or switch to **Browser STT** inside the Waiter screen.
- **For Sarvam `saaras:v4` voice recognition:**
  1. Sign up at [dashboard.sarvam.ai](https://dashboard.sarvam.ai/) and create a subscription key.
  2. Paste your key into `STT_API_KEY=` in `.env`, keep `STT_PROVIDER=sarvam` and `SARVAM_STT_MODEL=saaras:v4`.

Full guide: **[docs/API_SETUP.md#3-sarvam-ai-saaras-v4-optional--speech-to-text](docs/API_SETUP.md#3-sarvam-ai-saaras-v4-optional--speech-to-text)**.

---

### Step 8: Run the Application

From inside the `SmartDine` root folder:

```bash
# Start shared build + Express API (:3001) + Vite frontend (:5173) together
npm run dev
```

Other helpful commands:

```bash
# Type-check all TypeScript code across shared, server, and client
npm run typecheck

# Compile all three workspaces for production
npm run build

# Run production Express server (after npm run build)
npm --workspace=server run start

# Run automated offline tests (unit + Express API/workflows + React component/a11y)
npm test

# Run live integration tests against Supabase DB, RLS, Realtime, and Sarvam STT
npm run test:live

# Run the 34-case AI order parsing accuracy suite (live Gemini vs Demo Mode)
npm run test:accuracy
npm run test:accuracy:demo
```

Once `npm run dev` says both `[server]` and `[client]` are ready, open:
- **[http://localhost:5173](http://localhost:5173)** — System Overview & Launcher
- **[http://localhost:5173/waiter](http://localhost:5173/waiter)** — Waiter Mobile POS (open in a second phone-sized window or Chrome DevTools device toolbar)
- **[http://localhost:5173/chef](http://localhost:5173/chef)** — Chef Kitchen Display (keep open side-by-side in landscape)
- Backend health endpoint: `http://localhost:3001/api/health` (proxied automatically via `/api` on `:5173`).

To stop the servers cleanly, press **`Ctrl + C`** in the terminal.

---

### Step 9: Quick Verification Checklist

1. Open [http://localhost:5173](http://localhost:5173): confirm **Supabase DB** says `Connected`, **Realtime Key** says `Configured`, and **Menu Items** shows `20`+.
2. Open `/waiter` and `/chef` in two browser windows side by side; confirm both show **Live** / **Live Sync** green badges.
3. On `/waiter`, tap **Type instead** (or the mic) and submit `"Two masala dosa, one no onion"`. Verify two lines appear, tap **Send to Kitchen**, and verify the ticket slides onto `/chef` within ~1 second without refreshing.
4. On `/chef`, tap **Got it** or **Preparing**, then try removing that item on `/waiter` to test the `"Chef has already started"` guard.

If anything fails, check **[docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)**.

---

## 2-Minute Live Demo Script (`SMARTDINE_SPEC.md` §13)

1. **Chef marks Filter Coffee unavailable:** In `/chef` -> **Menu** tab, search `coffee`, toggle **Filter Coffee** off. Waiter receives an immediate sound chime and `Menu Update · Kitchen` banner.
2. **Waiter speaks a messy code-mixed order:** On `/waiter` (Table 6), speak or enter:  
   `"Table six, ek plain dosa, no wait, two dosa, one no onion, aur three filter coffee"`
3. **System flags unavailable + asks clarification:** `Filter Coffee` is blocked (`Unavailable` banner with optional **Suggest alternatives**), and SmartDine asks `"Which dosa: Masala, Plain, Set, or Rava?"`. Tap **Masala Dosa**.
4. **Submit & sync live:** Tap **Send to Kitchen**. Chef receives the KOT with bold Brick Red modifier chips and `[DIETARY]` relay warning.
5. **Acknowledge & edit post-send:** Chef taps **Got it** then **Preparing**; Waiter adds `1× Idli` via **Quick Menu** or mic (`"Remove the plain dosa"`), triggering the **Rev 2 / CHANGED / NEW** flow cleanly.

---

## Further Documentation

- **[API & External Services Setup Guide](docs/API_SETUP.md)** — Detailed walkthroughs for Supabase, Gemini, Sarvam AI, and Browser Speech fallback.
- **[Environment Variables Reference](docs/ENVIRONMENT_VARIABLES.md)** — Complete breakdown of every variable read by client and server.
- **[Troubleshooting Guide](docs/TROUBLESHOOTING.md)** — Diagnosing connection, RLS, seed, microphone, STT, and Gemini issues.

---

## Project Status

All Milestones 1–11 are complete: Supabase PostgreSQL + Realtime + RLS, Mobile Waiter POS + Quick Menu + Live Waveform, Landscape Chef KDS + Print KOT, Sarvam Saaras v4 STT + Browser fallback, Gemini `POST /api/parse`, ambiguity/unavailable/unknown guards, live post-send editing, `"Can't do"` / unavailability flow, automated test & 34-case parser accuracy suites (`16/16` core tests, `2/2` live Supabase/Sarvam integration tests, `34/34` live Gemini & Demo parser accuracy), and full beginner documentation.
