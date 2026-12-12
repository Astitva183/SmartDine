# PROJECT: SmartDine Voice — voice-first order taking for waiters, with a live kitchen screen

You are a senior full-stack engineer and product designer. Build a working, demo-ready prototype of the product described below. Build it in the milestones listed at the end, and stop after each milestone so I can test it. Do not skip ahead, and do not rewrite working parts unless I ask.

## 1. What this product is

SmartDine Voice lets a restaurant waiter speak a customer's order once, in messy, code-mixed speech (Kannada, Hindi, English), and have it reach the kitchen as a clean, structured ticket with every modifier intact.

Core claim: "We don't replace the waiter. We make what they say reach the kitchen intact."

There are only two users and two views:
- **Waiter view** (phone, one-handed use, noisy environment)
- **Chef view** (laptop or tablet mounted in the kitchen; touch or mouse only, no voice)

There is NO customer-facing app in this prototype. Do not add one.

Restaurant name for the demo: [[RESTAURANT NAME]]
Currency symbol: [[CURRENCY, e.g. ₹]]
Languages the waiter may speak: [[LANGUAGES, e.g. Kannada, Hindi, English]]

## 2. Tech stack

Preferred stack (change only if you have a strong reason, and tell me why):
- Frontend: [[FRONTEND, e.g. React + Vite + TypeScript + Tailwind CSS]]
- Backend: [[BACKEND, e.g. Node.js + Express]], a thin server whose main job is to keep API keys off the browser and call the LLM
- Database + realtime sync: [[DB/REALTIME CHOICE, e.g. Supabase (Postgres + Realtime)]]. Use realtime subscriptions so the kitchen updates instantly with no page refresh
- Hosting: [[HOSTING, e.g. run locally for now]]

Requirements:
- All secrets live in a `.env` file that is git-ignored. Provide a `.env.example` with these keys and blank values:
  - `STT_PROVIDER=` [[browser | wispr | whisper | other]]
  - `STT_API_KEY=` [[YOUR STT API KEY, if any]]
  - `LLM_PROVIDER=` [[YOUR LLM PROVIDER]]
  - `LLM_MODEL=` [[YOUR MODEL NAME]]
  - `LLM_API_KEY=` [[YOUR LLM API KEY]]
  - `DATABASE_URL=` [[YOUR DATABASE URL]]
  - `REALTIME_URL=` [[YOUR REALTIME URL]]
  - `REALTIME_ANON_KEY=` [[YOUR PUBLIC/ANON KEY]]
- NEVER put an LLM or STT secret key in frontend code. The browser calls our own `/api/...` endpoints only.
- Include a **Demo Mode** toggle (an env flag): when on, speech input can be replaced by a text box, and the LLM call can use a small set of canned responses. This is my safety net on stage.

## 3. Data model

Create these tables (or equivalent), plus seed data:

- `menu_items`: id, name, aliases (array: spellings, transliterations, nicknames, abbreviations), price, category, contains (array of ingredients such as onion, garlic, egg, nuts, dairy), valid_modifiers (array), available (boolean)
- `tickets`: id, table_number, status (draft | sent | in_progress | ready | closed), waiter_name, raw_transcript (text; keep a history of transcripts), created_at, updated_at, revision (integer, increments when edited after sending)
- `ticket_items`: id, ticket_id, menu_item_id, quantity, modifiers (array), item_status (new | acknowledged | preparing | ready | removed | cannot_make), is_changed (boolean), change_note
- `ticket_events`: id, ticket_id, ticket_item_id (nullable), type (sent | edited | acknowledged | cannot_make | already_started | ready | removed), created_at

Seed `menu_items` with about 20 realistic South Indian cafe/restaurant items for [[RESTAURANT NAME]]. Make the seed data deliberately tricky for demo purposes:
- Several items sharing a word (Masala Dosa, Plain Dosa, Set Dosa, Rava Dosa) so that "dosa" alone is ambiguous
- Aliases and common misspellings for every item (e.g. Bisi Bele Bath: "bisibele bath", "bisi bele bhath", "BBB")
- At least two items containing onion or garlic, and a few with egg, dairy, or nuts
- Exactly one item with `available = false` at start
- Valid modifiers per item (e.g. "no onion", "less spicy", "extra crispy", "less sugar", "no sugar", "extra chutney")

## 4. Waiter view: detailed specification

Mobile-first, portrait, one-handed. Design for use while walking, in a hurry.

### 4.1 Layout (top to bottom)
1. **Top bar:** restaurant name, table selector (large, tappable number chips or a number pad), connection status dot, small "processed in X.Xs" timer after each parse.
2. **Order panel (main area):** the live order, split into clear columns or rows. Every line shows:
   - **Item** (dish name, large)
   - **Quantity** (with big − and + buttons)
   - **Modifiers** as **red chips** (always red, always visible, never hidden in a menu). A small ✕ on each chip removes it. A "+ modifier" button shows that item's valid modifiers.
   - A remove (trash) button per line
3. **Transcript strip:** shows the raw transcript of what the waiter said, with the structured order updating beside or below it, so the "messy speech → clean order" transformation is visible.
4. **Big mic button (hero element):** very large, centered at the bottom, thumb-reachable. Push-to-talk (hold or tap to start and stop). States:
   - Idle: calm, inviting
   - Listening: animated pulse and live waveform
   - Thinking: spinner or progress dots
   - Asking you a question: a distinct accent color
   - Error: clear message plus retry
5. **Primary action:** a large **Send to Kitchen** button. It is disabled until at least one line exists and no question is pending. A confirmation sheet is NOT needed (there is no read-back), but the full order must be visible above the button at all times.
6. **Fallback:** a visible "Type instead" input for the same flow.

### 4.2 Behavior before sending (draft)
- The waiter speaks; the transcript appears; the structured order builds up as items, quantities, and red modifier chips.
- The waiter can speak again to add more items, and everything accumulates into the same draft.
- Self-corrections inside one sentence must be resolved ("two coffee, no wait, three" → 3).
- Quantity-aware modifier splitting: "two masala dosa, one no onion" → two separate lines (1 plain, 1 with "no onion").
- If the AI is unsure, it shows ONE short question as a card above the mic, and speaks it aloud (browser speech synthesis; add a mute toggle). The waiter answers by voice or by tapping option buttons shown on the card. Example: "Which dosa: Masala, Plain, or Set?"
- If a dish is unavailable: show a clear banner "Filter Coffee is unavailable" with alternatives. Never add it to the order.
- If a dish is not on the menu: say so and do not guess.
- Nothing is sent to the kitchen until the waiter taps **Send to Kitchen**. The ticket is created by a structured function call, only at that moment.

### 4.3 Behavior after sending (live editing)
The order stays editable after it is sent, because customers change their minds:
- Waiter can speak changes ("Table six, add one filter coffee", "remove the plain dosa", "bisibele bath, no spice at all") or use the + / − / ✕ / "+ modifier" controls.
- Every edit updates the ticket in realtime and increments `revision`.
- Changed lines are marked in the waiter view as **CHANGED** (amber), new lines as **NEW** (green), removed lines struck through as **REMOVED** (grey).
- If the chef has already started an item, a removal or a modifier change must not silently succeed. Show the waiter a prompt: "Chef has already started this item. Ask the chef or keep it?" and notify the kitchen.
- Show kitchen responses live on the waiter's phone (as a toast and an in-order badge): "Got it", "Can't do", "Already started", "Ready". Use vibration and sound where the browser allows it.

### 4.4 Table handling
Waiter can have several tables open. A simple switcher at the top shows open tables with status dots (draft, sent, ready).

## 5. Chef view: detailed specification

Laptop or tablet, landscape, readable from 2 meters, dark theme by default, no voice features.

### 5.1 Tickets board
- A horizontal board of ticket cards, oldest first. New tickets slide in with a subtle animation and a short sound (with a mute toggle).
- Each card shows: table number (very large), waiter name, ticket age timer, revision badge.
- **Timer color coding:** neutral (new) → amber (getting long) → red (late). Thresholds are configurable constants (put them in one config file with defaults [[AMBER AFTER X MIN]] and [[RED AFTER Y MIN]]).
- Each item line shows quantity and dish name in large text. **Modifiers sit directly under the dish in red chips, in bold.** Modifiers must be the most noticeable part after the dish name.
- **Protected modifiers** (no onion, no garlic, no egg, no nuts, no dairy, jain, vegan, allergy-related): shown with a warning icon and require the chef to tap **Got it** or **Can't do** before the item can be marked preparing. Never imply the system verified that a dish is safe; it only carries the instruction through.
- Item actions (large buttons): **Got it**, **Can't do**, **Preparing**, **Ready**. Ticket-level action: **Ready all**.
- After a ticket is edited, show a **CHANGED** badge and highlight exactly which lines are NEW, CHANGED, or REMOVED. Removed lines stay visible, struck through, until acknowledged.
- A **Print ticket** button on each card that opens a clean print-friendly view (for restaurants that use printers).

### 5.2 "Can't do" flow
When the chef taps **Can't do** on an item:
1. The waiter's phone is alerted immediately.
2. The chef sees one optional extra button: **Also mark unavailable for everyone**. One tap sets `menu_items.available = false`, which the waiter's phone sees instantly.

### 5.3 Menu tab
A second tab on the chef view lists all menu items with a big availability toggle each. A change reaches waiter phones in realtime. Include a search box.

## 6. The AI parsing layer

Create a backend endpoint `POST /api/parse` that takes:
- `transcript` (string)
- `table_number`
- `current_draft_or_ticket` (the order built so far, so edits and corrections can reference it)
- the full current menu, including `available` flags, fetched from the database

It calls the LLM ([[YOUR LLM PROVIDER]], model [[YOUR MODEL NAME]]) with a system prompt, the menu, the current order, and the transcript, and returns strict JSON. Validate the JSON against a schema on the server; if it is invalid, retry once, then return a safe error.

### 6.1 System prompt for the LLM (use this, refine wording if needed)
"You convert a restaurant waiter's spoken order into structured operations on an order. The waiter speaks a natural mix of Kannada, Hindi, and English with fillers, hesitations, and self-corrections.

Rules:
1. Use ONLY dishes from the provided menu. Never invent dishes, prices, or modifiers.
2. Match dish names using the menu's aliases and spellings, including transliterations and abbreviations.
3. Resolve self-corrections: the last stated quantity or choice wins ("two, no wait, three" means 3).
4. If a quantity has different modifiers, split into separate lines ("two dosa, one no onion" means one plain and one with no onion).
5. Attach each modifier only to the item it was spoken for. If it is unclear which item, ask a question.
6. Treat dietary modifiers (no onion, no garlic, no egg, no nuts, no dairy, jain, vegan) as protected. Always include them exactly, and never drop or soften them.
7. If a request is ambiguous (for example 'dosa' matches several items), return an ask_question operation with ONE short question and 2 to 4 options. Do not guess.
8. If a dish is marked unavailable, do not add it. Report it in 'unavailable' with up to 3 alternatives from the same category.
9. If a dish is not on the menu, report it in 'unknown'. Do not substitute.
10. The waiter may also edit existing items: add, remove, change quantity, add or remove a modifier. Express these as operations on the current order.
11. Output only valid JSON matching the schema. No explanations."

### 6.2 Output schema
```json
{
  "operations": [
    {"op": "add_item", "menu_item_id": "masala_dosa", "quantity": 1, "modifiers": ["no onion"]},
    {"op": "update_quantity", "target": "line_id_or_menu_item_id", "quantity": 3},
    {"op": "remove_item", "target": "line_id_or_menu_item_id"},
    {"op": "add_modifier", "target": "line_id_or_menu_item_id", "modifier": "less spicy"},
    {"op": "remove_modifier", "target": "line_id_or_menu_item_id", "modifier": "no onion"},
    {"op": "ask_question", "question": "Which dosa: Masala, Plain, or Set?", "options": ["Masala Dosa", "Plain Dosa", "Set Dosa"]}
  ],
  "unavailable": [{"requested": "filter coffee", "alternatives": ["Tea", "Badam Milk"]}],
  "unknown": ["pizza"]
}
```

### 6.3 Few-shot examples (include these in the prompt and add three more of your own)
1. "Table six, two masala dosa, one no onion, uh, one filter coffee less sugar" → one Masala Dosa plain, one Masala Dosa with "no onion", one Filter Coffee with "less sugar".
2. "Ek plain dosa, no wait, two plain dosa, ondu bisibele bath, spicy kam" → 2 Plain Dosa, 1 Bisi Bele Bath with "less spicy".
3. "Two dosa, one no onion" → ask_question (which dosa?).
4. "Three filter coffee" when Filter Coffee is unavailable → unavailable plus alternatives.
5. (Editing a sent ticket) "Remove the plain dosa and add one idli" → remove_item and add_item.
6. "Bisibele bath, no spice at all" on an existing item → add_modifier "no spice" and remove "less spicy".
[[ADD YOUR OWN EXAMPLES HERE]]

## 7. Speech input layer

Build speech input behind a small interface, so providers can be swapped without touching the UI:
- `startListening(languageHint)`, `stopListening()`, `onTranscript(text)`, `onError(error)`
- Default implementation: the browser's built-in speech recognition. Language hint: [[e.g. kn-IN, hi-IN, en-IN]]
- Provider slot for Wispr Flow or another service: [[WISPR FLOW / OTHER STT: documentation link, SDK name, endpoint, and key]]. Leave a clearly labeled stub file for this and explain in the README what to fill in.
- Always provide the "Type instead" fallback and Demo Mode.

## 8. Design direction

Goal: the cleanest, most attractive, easiest-to-understand ordering UI possible. It should look like a premium, modern product, not a template. Before designing, review the common patterns in leading POS and kitchen-display systems (for example Toast, Square, Lightspeed, Petpooja, and similar) and adopt what works best:
- Large tap targets (at least 48px, ideally 56px or more on the waiter view)
- Status communicated by color AND icon/text, never color alone
- Order lines in a clear grid: item | quantity | modifiers
- Color-coded ticket timers on the kitchen screen
- Minimal chrome: no clutter, few simple colors, generous spacing
- Immediate visible feedback for every action

Visual system:
- **Waiter view:** light theme, clean white and warm neutral background, one confident primary color for the mic and Send button, red reserved exclusively for modifiers and protected warnings
- **Chef view:** dark theme, high contrast, large type, status colors (neutral, amber, red, green)
- Brand color: [[BRAND COLOR OR "choose a warm, appetizing palette"]]
- Typography: one clean sans-serif family [[FONT OR "choose one"]]; a clear scale with large numbers for table and quantity
- Rounded cards, soft shadows, 8px spacing grid
- Motion: subtle and purposeful only (mic pulse, ticket slide-in, chip highlight on change); respect reduced-motion settings
- Accessible: WCAG AA contrast, visible focus states, labels on icon-only buttons

Required UI states, each must be designed, not left default: empty order, listening, thinking, question pending, unavailable dish, unknown dish, sent, changed after send, kitchen responded, offline, error.

## 9. Realtime behavior

- Waiter sends or edits → chef view updates within about a second, with no refresh.
- Chef toggles availability or responds to an item → waiter phone updates instantly.
- Handle disconnects cleanly: show an offline indicator, queue nothing silently, and reconnect with backoff. Avoid reconnect loops.

## 10. Testing

- Create a `tests/` folder (or a `/dev/test` page) with a list of utterances and their expected structured results, and run them through `/api/parse`. Include at least 30 cases covering:
  - self-corrections, quantity splitting, alias matching, ambiguity questions
  - unavailable dishes, unknown dishes, protected modifiers
  - edits to existing orders (add, remove, change quantity, add/remove modifier)
  - code-mixed phrases and filler words
- Print a pass/fail summary table and the accuracy percentage. I will show this to judges.

## 11. Build order (stop and let me test after each milestone)

1. Project setup, `.env.example`, seed menu, database tables, README with run steps.
2. Waiter view UI with mock data only: layout, big mic, order lines, red modifier chips, +/−, states.
3. Chef view UI with mock tickets: board, timers, buttons, Menu tab.
4. Realtime sync between the two views (create ticket, receive on the other screen).
5. Speech input layer (browser STT first) plus the "Type instead" fallback.
6. `/api/parse` with the LLM, schema validation, and the operations applied to the draft.
7. Ambiguity questions, unavailable and unknown handling.
8. Editing after send, CHANGED/NEW/REMOVED markers, "already started" handling.
9. Can't do flow, mark unavailable for everyone, Print ticket.
10. Test suite and accuracy report.
11. Visual polish pass and a demo script in the README.

## 12. Rules for you while building

- Explain choices briefly; keep code readable and commented.
- When something is unclear, make a reasonable assumption, state it in one line, and continue.
- Never claim a dish is safe for allergies; the product only relays instructions.
- Do not add features that are not listed here.
- When I report a bug, change only what is needed to fix it and tell me which files you touched.

## 13. Deliverables

Working code, `.env.example`, a seeded database, a README (setup, how to run both views, where to put each key, how Demo Mode works), the test suite, and a 2-minute demo script that follows: chef marks Filter Coffee unavailable → waiter speaks a messy order → system flags the unavailable item and asks which dosa → waiter answers → sends → ticket appears on the chef screen with red modifiers → chef taps Got it → waiter changes the order → CHANGED badge appears.