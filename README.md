# SmartDine Voice — Multilingual Restaurant Ordering & Live Kitchen System

> **"Your restaurant. Your language. Just speak."**

**SmartDine Voice** is a QR-launched, voice-first multilingual restaurant assistant and real-time kitchen operations suite built for regional Indian eateries, showcased with a complete 20-dish Karnataka restaurant prototype (**Namma Mane Tiffins**, Tables 1–8).

**Team:**
- **Mousin Ali** — Team Leader
- **Astitva Singh**
- **Sarthak Sidhant**

---

## One-Command Launch (Docker — Recommended for Judges)

**Zero `.env` file and zero external API keys required.** SmartDine Voice boots straight into production mode with its built-in 5-language deterministic NLU, Browser Web Speech fallback, Visual Menu touch mode, and persistent state volume:

To try cloud services without editing a file, open **Optional: add API keys** on the table assistant page and enter a Gemini key, a Sarvam key, or both. These keys are kept only in the current browser tab and sent with that tab's requests; closing the tab clears them. Use localhost or HTTPS, and only enter keys on a server you trust. The app does not verify a key until it is used. Server-wide keys may still be set using `.env`.

```bash
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** once healthy:
- `/` — QR Table Launcher (Tables 1–8) & runtime status indicator
- `/table/1` — Customer Voice + Chat Assistant (with expandable Cart, Confirm Order sheet, and Live Order Status Tracker)
- `/table/1/menu` — Full 20-dish Visual Menu with filters, photos, dietary flags, ingredients & allergen alerts
- `/dashboard` — Real-time Kitchen Queue, Waiter Call Alerts, and Live Menu Availability toggles (SSE-powered)

To enable optional cloud AI/voice inside Docker without modifying code:

```bash
GEMINI_API_KEY=your_key SARVAM_API_KEY=your_key docker compose up --build
```

---

## Keyless Operation & Automatic Outage Fallback

SmartDine Voice is engineered to **never go down** when API keys are absent, rate-limited, costly, or offline:

| Capability | When API Keys Are Set | When Keys Are Unset / API Fails |
|---|---|---|
| **Multilingual NLU** | Gemini (`gemini-3-flash-preview` / `3.5-flash`) or Sarvam (`sarvam-m`) function calling | Built-in deterministic NLU across **EN, HI (Devanagari + Hinglish), KN (Kannada + Kanglish), TA (Tamil + Tanglish), TE (Telugu + Tenglish)** |
| **Speech-to-Text (STT)** | Sarvam STT (`api.sarvam.ai`) or Gemini multimodal audio | Automatic Browser `SpeechRecognition` (`en-IN`, `hi-IN`, `kn-IN`, `ta-IN`, `te-IN`) + quick-tap & text input |
| **Text-to-Speech (TTS)** | Sarvam TTS or Gemini TTS (`audio/wav`) | Automatic Browser `window.speechSynthesis` + mute/replay controls |
| **Pure Touch Mode** | Always available | Full Visual Menu browsing, filters, cart steppers, confirmation sheet, and waiter calls |

---

## Local Node.js Development & Testing

Requirements: **Node.js 20+** (tested on Node 22/26).

```bash
# 1. Install dependencies
npm install

# 2. Build frontend & start production server on http://localhost:3000
npm run build
npm start

# Or run Express API (port 3000) + Vite HMR dev server (port 5173) together
npm run dev

# 3. Run full-stack automated E2E test suite
npm test
```

If you want to configure custom local environment variables, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

---

## Architecture & Anti-Hallucination Guardrails

- **Single Source of Truth (`shared/menuData.mjs`)**: 20 authentic Karnataka dishes across `Breakfast`, `Meals`, `Snacks`, `Desserts`, and `Beverages`, each with regional script names (`en`, `kn`, `hi`, `ta`, `te`), English transliteration, integer INR prices, diet/vegan/Jain/onion-garlic flags, spice level (1–5), ingredients, allergens, prep time, and local dish photography (`client/public/dishes/*.jpg`).
- **Strict Server-Side Grounding (`server/menuService.mjs`, `server/cartOrderService.mjs`)**:
  - Client-supplied prices or totals are never accepted; every line total and cart total is computed exclusively on the server.
  - Sold-out dishes (initially `Donne Biryani` and `Mangalore Buns`, plus any item toggled off in `/dashboard`) are blocked from cart additions and return dietary-safe available alternatives.
  - Persistent per-table dietary memory (`vegetarian`, `vegan`, `jain`, `noOnionGarlic`, `allergies`) is stored in `data/state.json` via atomic writes (`server/store.mjs`).
  - **Mandatory Two-Step Order Confirmation**: `placeOrder()` rejects any call without prior confirmation snapshot and explicit `confirmed === true`.
- **Real-Time Kitchen Sync (`GET /api/events`)**: Server-Sent Events push `order_created`, `order_updated`, `menu_updated`, `cart_updated`, and `waiter_called` events instantaneously across customer tables and the kitchen dashboard.

---

## Deployment

The root [`Dockerfile`](Dockerfile) exposes port `3000` and includes a health check at `/api/health`.
