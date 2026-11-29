# SmartDine Voice — 2m30s Demo Video Recording Script

**Product:** SmartDine Voice (*Namma Mane Tiffins* prototype)  
**Tagline:** *Your restaurant. Your language. Just speak.*  
**Team:** Mousin Ali (Team Leader), Astitva Singh, Sarthak Sidhant  
**Runtime Setup:** Start with `docker compose up --build` (or `npm start`) at `http://localhost:3000`. Works with zero API keys or with optional `GEMINI_API_KEY` / `SARVAM_API_KEY`. Open two browser windows side by side: **Customer Mobile View** (left, 390px) and **Restaurant Dashboard** (`/dashboard`, right).

---

## [0:00 – 0:15] Hook & QR Table Launch (`/`)
- **Visual:** Show the Demo Launcher (`/`) with Table `3` selected, QR code graphic, and the status pill confirming keyless/cloud readiness. Click **"Scan QR & Open Table Assistant"** -> navigates to `/table/3`.
- **Narration:** "Walk into a local Karnataka eatery as a visitor and menus feel intimidating—especially when staff are slammed. With SmartDine Voice, a guest simply scans Table 3's QR code and speaks naturally in their own language."
- **On-Screen Action:** Welcome greeting plays/displays automatically. Point out the 5 language chips (`EN | हिं | ಕನ್ನಡ | தமிழ் | తెలుగు`) and bottom Cart Bar.

## [0:15 – 0:35] Scenario 1 — Hinglish Budget Veg Recommendation
- **Action:** Tap Mic (or type in the input bar):  
  > *"Mujhe 200 rupaye ke andar ek vegetarian meal batao"*
- **Expected Response:** Language pill switches dynamically to **हिन्दी**. Assistant responds in Hindi with grounded vegetarian meals under ₹200—`बिसी बेले भात (Bisi Bele Bath)` ₹130, `वांगी भात (Vangi Bath)` ₹125, `रागी मुद्दे ಮತ್ತು ಸಾರು / रागी मुद्दे और सारू (Ragi Mudde with Saaru)` ₹120—with real dish photography and diet badges.
- **Narration:** "No translations bolted on—it detects Hinglish, switches to Hindi, and pulls only verified vegetarian meals under ₹200 directly from the server's menu truth."

## [0:35 – 0:55] Scenarios 2 & 4 — Grounded Q&A, Dietary Memory & Sold-Out Guardrail
- **Action:** Switch to English naturally:
  1. > *"What is Bisi Bele Bath? Is it spicy?"*  
     *(Assistant cites ingredients, spice level 3/5, and dairy/cashew allergens.)*
  2. > *"Does it have peanuts?"*  
     *(Anaphoric follow-up answers strictly from `menuData` ingredients/allergens—no peanuts, contains cashews & ghee.)*
  3. > *"Add Donne Biryani"*  
     *(Blocked! States Donne Biryani is sold out and offers available meal alternatives.)*
  4. > *"I am vegan and allergic to peanuts"*  
     *(Saves persistent Vegan + Peanut-free chips in header.)*
- **Narration:** "Dietary memory locks in for the entire session, and sold-out dishes can never be hallucinated into an order."

## [0:55 – 1:15] Scenario 7 — Mid-Conversation Switch to Kannada
- **Action:** Tap Mic or enter Kannada / Kanglish:  
  > *"ನೀರ್ ದೋಸೆ ಎರಡು ಕೊಡಿ"* *(or `"Neer Dosa eradu kodi"`)*
- **Expected Response:** Header language flips immediately to **ಕನ್ನಡ**, assistant replies in Kannada confirming `ನೀರ್ ದೋಸೆ (Neer Dosa)` ₹80 × 2 added (`₹160`).
- **Narration:** "Another diner at the same table speaks Kannada—the assistant switches mid-conversation without resetting the cart or allergies."

## [1:15 – 1:35] Scenario 3 — Multi-Item Natural Cart Editing
- **Action:** First tap `+ Add` on **Idli Vada Sambar** (or add Filter Coffee via quick tap, noting dairy warning if vegan/resetting prefs), or show multi-item voice edit:
  > *"Add two Set Dosa and remove one Neer Dosa"* *(or with coffee in cart: `"Add two masala dosas and remove the coffee"`)*
- **Expected Response:** Both operations apply atomically in one turn; bottom Cart Bar displays exact server-computed `₹` total. Open the Cart Drawer briefly to show `-` / `+` steppers and real dish thumbnails.

## [1:35 – 1:55] Scenario 5 — Two-Step Order Confirmation Gate
- **Action:** Say or type:
  1. > *"Place my order"*  
     *(Confirm Order sheet opens; assistant reads back every item, quantity, and server `₹` total—zero order created yet.)*
  2. > *"Yes, confirm"* *(or tap **"Send to Kitchen"**)*  
     *(Order `ORD-1001` enters `New` status; Cart clears; Live Order Status Tracker appears at bottom.)*
- **Narration:** "Every order passes a mandatory two-step confirmation readback—the AI cannot place a surprise kitchen ticket."

## [1:55 – 2:15] Scenario 6 — Live Kitchen Dashboard & Real-Time SSE (`/dashboard`)
- **Action:** Focus the right-hand **Restaurant Dashboard** (`/dashboard`):
  1. Show `ORD-1001` appearing instantly via SSE (`order_created`) without page refresh.
  2. Click **Preparing** -> **Ready** -> **Served** and watch Table 3's live order tracker update in real time.
  3. On Table 3, tap **Call Waiter** -> show alert in Dashboard -> click **Acknowledge**.
  4. Toggle **Masala Dosa** to **Sold Out** in Dashboard's Live Menu panel -> Table 3 Visual Menu dims Masala Dosa immediately via `menu_updated`.
- **Narration:** "Every cart update, order status step, waiter alert, and 86'd menu item streams live over Server-Sent Events."

## [2:15 – 2:30] Scenario 8 — Pure Touch Fallback & Keyless Wrap-Up
- **Action:** Open **Visual Menu** tab (`/table/3/menu`), filter by `Veg` / `Under ₹100`, tap a dish photo to open `DishDetailsModal`, and show the full dish details.
- **Narration:** "Even with no microphone, no cloud API keys, or noisy dining rooms, guests get a full multilingual touch menu backed by our deterministic NLU and single-command Docker deployment. That's SmartDine Voice."
