# Diner AI ordering API

The waiter is replaced by an AI food assistant on the diner's phone. A diner scans the
table QR code, picks a language, asks the assistant and builds a cart. They place the
order, which lands on the existing kitchen display. Then they track it, get the bill,
leave feedback and can opt in to WhatsApp loyalty. Staff are called for anything the
assistant should not handle.

Setup: run `supabase/migrations/002_diner_ai_ordering.sql` in the Supabase SQL editor.
`GET /api/health` reports `dinerOrderingReady: true` once it has run. The server then
syncs dish details from `data/menu_details.json` on every start.

Languages: `en`, `hi`, `kn`, `ta`, `te`, `ml`.

Voice: Sarvam handles both sides of speech. Saaras `saaras:v4` turns what the diner
says into text, and Bulbul `bulbul:v3` speaks the assistant's reply in the table's
language. Gemini handles the understanding: recommending, explaining dishes and editing
the cart.

## Diner

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/menu` | | Dishes with description, ingredients, preparation, `spice_level` 0–2, `is_veg`, `protein_level`, `tags`, and `allergens` (peanuts, tree nuts, dairy, gluten, egg, mustard, sesame) and `diet_flags` (onion, garlic, coconut) worked out from the ingredients |
| GET | `/api/reviews` | | Restaurant reviews. `source: "google"` when `GOOGLE_PLACES_API_KEY` and `GOOGLE_PLACE_ID` are set (live Google Maps reviews, cached 30 minutes); otherwise `source: "sample"` from `data/sample_reviews.json`, which the app labels as samples. Also the average SmartDine feedback rating |
| POST | `/api/sessions` | `{table_number, token?, language?}` | `201` for a new session, `200` for joining the table's live one. Also returns `greeting` and `suggestions` |
| GET | `/api/sessions/:id` | | `{session, cart, order}` |
| PATCH | `/api/sessions/:id` | `{language?, order_note?, preferences?: {veg_only, avoid, max_spice, budget}}` | Session view. `preferences` comes from the menu's allergy sheet and replaces what the table had; the assistant then follows it |
| PUT | `/api/sessions/:id/cart` | `{lines:[{menu_item_id, quantity, modifiers}], order_note?}` | Session view. Unknown dishes, sold-out dishes and unknown notes are refused |
| POST | `/api/sessions/:id/cart/items` | `{menu_item_id, quantity, modifiers?}` | Session view |
| POST | `/api/sessions/:id/assistant` | `{message, via?: 'text'\|'chip', speak?: boolean}` | `AssistantReply` (below). With `speak: true` it also includes `speech` |
| POST | `/api/sessions/:id/assistant/voice` | multipart `audio`, optional `speak=false` | `AssistantReply` plus `heard`. Sarvam hears it, and the reply comes back as `speech` too |
| POST | `/api/sessions/:id/speech` | `{text}` (up to 600 characters) | `audio/mpeg` of the text in the table's language, for the greeting, a dish description or a replay |
| GET | `/api/sessions/:id/messages` | | Conversation history |
| POST | `/api/sessions/:id/order` | | `{order, added_to_existing}`. A later round is added to the same kitchen ticket |
| POST | `/api/sessions/:id/service-requests` | `{kind: call_staff\|water\|bill\|allergy_check\|cutlery\|other, note?}` | `{request}`. A repeat of an open request is not sent twice |
| GET | `/api/orders/:ticketId?session_id=` | | `OrderView`: stage `placed → preparing → ready → served`, items, a rough `estimate_minutes` |
| GET | `/api/orders/:ticketId/bill?session_id=` | | Bill with subtotal, CGST 2.5%, SGST 2.5%, round-off and total |
| POST | `/api/orders/:ticketId/feedback` | `{session_id, rating 1–5, comment?}` | One per order |
| POST | `/api/orders/:ticketId/loyalty` | `{session_id, phone, name?, whatsapp_consent: true}` | Masked phone and points (1 point per ₹10, once per order) |

A diner can only see orders from their own table session.

### AssistantReply

- `reply`: text in the session language.
- `intent`: what the diner wanted.
- `recommendations`: `[{menu_item_id, name, price, reason}]`. Shown as dish cards.
- `dish_info_id`: a dish to open in detail.
- `applied_operations`: cart changes, already made.
- `cart`: the updated cart.
- `question`: `{text, options}` to show as tappable answers.
- `confirm_order`: show a Place order confirmation. The assistant never sends an order itself.
- `service_request`: set when staff were called.
- `suggestions`: follow-up chips.
- `preferences`: what the table avoids, `veg_only`, `max_spice`, `budget`. Remembered for the whole visit.
- `provider`: `gemini`, or `rules` when Gemini is off or fails.
- `speech`: `{audio_base64, mime: 'audio/mpeg', voice}`, the reply spoken by Sarvam. It is `null` with a `speech_error` if Sarvam fails; the text reply still arrives.

### Safety checks on the server

The server checks every assistant turn, whatever the model says:

- Dishes must exist on the menu and be available.
- Recommendations must fit the table's diet and allergies.
- Dish notes must be ones the kitchen offers. Dietary notes are always allowed.
- A reply that names a dish the table cannot eat is replaced.
- "No onion" and similar notes are added automatically when the table avoids that ingredient.
- The order total is computed by the server.
- Each table session is limited to 30 messages in 10 minutes.

## Staff

These need the `x-staff-key` header when `STAFF_API_KEY` is set.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/staff/tables` | QR link for each table: `PUBLIC_APP_URL/table/<n>?t=<token>` |
| GET | `/api/staff/service-requests?status=open,acknowledged` | Calls from tables. Also on Supabase Realtime (`service_requests`) |
| PATCH | `/api/staff/service-requests/:id` | `{status: acknowledged\|done}` |
| GET | `/api/staff/insights?days=7` | Orders, revenue, top dishes, ratings, comments, what diners ask the assistant, languages, most recommended dishes, conversion rate, busiest hours |
| POST | `/api/orders/:ticketId/served` | The food reached the table |

The kitchen display keeps using `/api/tickets`. Diner orders show there with the order
taker "SmartDine AI". Closing a ticket ends that table's session.

## Screens

- `/table/:n?t=<token>`: the diner app, opened from the table's QR code. A welcome screen with six greetings to pick a language, then three tabs:
  - **Ask:** the AI assistant, by text or voice, with spoken replies.
  - **Menu:** search, filters, allergens on every dish, the allergy sheet and reviews.
  - **Order:** the cart, a note for the kitchen, live tracking, the bill, a rating and WhatsApp loyalty.
  - **Call staff** is always in the top bar.
  - Adding a dish the table avoids asks for confirmation first.
- `/staff`: the floor view: table calls (allergy checks first), open orders (mark served, close table), printable table QR cards, and insights.
- `/chef`: the kitchen display, unchanged.
- `/waiter` now redirects to `/table/4`.

## Settings (.env)

- `STT_API_KEY`: the Sarvam key, used for both speech-to-text and text-to-speech.
- `TTS_PROVIDER=sarvam` (default) and `SARVAM_TTS_MODEL=bulbul:v3` (default).
- `SARVAM_TTS_SPEAKER`: optional fixed voice. Leave it empty to get a voice per language: English ishita, Hindi priya, Kannada neha, Tamil ishita, Telugu priya, Malayalam priya.
- `SARVAM_TTS_PACE`: speaking speed, 0.5 to 2 (default 1).

- `STAFF_API_KEY`: protects the staff routes.
- `REQUIRE_TABLE_TOKEN=true`: a session can only start from the table's real QR code.
- `PUBLIC_APP_URL`: the base for the QR links.
- `GOOGLE_PLACES_API_KEY` and `GOOGLE_PLACE_ID`: optional. With both set, the reviews are the restaurant's real Google Maps reviews (the Places API must be enabled for the key).

## Left from the waiter screen

The waiter screen is gone from the app. Its server endpoints, `/api/parse` and `/api/stt`,
are still there, unused by the app, and can be deleted.
