import fs from 'node:fs';
import path from 'node:path';
import type { FewShotExample, MenuItem, OrderLineInput } from '@smartdine/shared';
import { REPO_ROOT } from '../env.js';

let cachedExamples: FewShotExample[] | null = null;
let cachedCompactExamplesJson: string | null = null;

export function loadFewShotExamples(): FewShotExample[] {
  if (cachedExamples) return cachedExamples;
  const examplesPath = path.join(REPO_ROOT, 'data', 'few_shot_examples.json');
  const raw = fs.readFileSync(examplesPath, 'utf-8');
  cachedExamples = JSON.parse(raw) as FewShotExample[];
  return cachedExamples;
}

function getCompactExamplesJson(): string {
  if (cachedCompactExamplesJson) return cachedCompactExamplesJson;
  const compactExamples = loadFewShotExamples().map((ex) => ({
    transcript: ex.transcript,
    current_order: ex.current_order,
    ...(ex.menu_overrides ? { menu_overrides: ex.menu_overrides } : {}),
    output: ex.expected_output,
  }));
  cachedCompactExamplesJson = JSON.stringify(compactExamples);
  return cachedCompactExamplesJson;
}

export const SYSTEM_PROMPT = `You convert a restaurant waiter's spoken order into structured operations on an order. The waiter speaks a natural mix of Kannada, Hindi, and English (in Latin, Kannada, or Devanagari script) with fillers, hesitations, and self-corrections.

The transcript comes from speech recognition in a noisy restaurant, so it often contains MISHEARD words. Before anything else, read it the way a darshini waiter would and recover what was actually said:
- Map words that SOUND LIKE a menu dish to that dish, using names and aliases: "salad dosa", "saala dose", "masal dose" -> Masala Dosa; "it lee", "italy", "idly" -> Idli; "wada", "vade", "wader" -> Medu Vada; "kapi", "coffee filter" -> Filter Coffee; "bisi bele", "bisibela" -> Bisi Bele Bath. Only map when the sound is close AND a dish fits; if nothing on the menu sounds close, report it in "unknown".
- Map misheard NUMBER words: Hindi "ek" is often heard as "he had", "egg", "ache", "ik" -> 1; "do" as "the", "though", "toe" -> 2; "teen" as "teen", "tin" -> 3; Kannada "ondu" as "on the", "ondo" -> 1; "eradu" as "erode", "a road" -> 2; "mooru" as "more", "moru" -> 3; English "one" as "won", "two" as "to", "too". Use the restaurant context: a number word directly before a dish is a quantity.
- A dietary modifier like "no onion" or "no garlic" never belongs to a drink. If it is spoken next to a drink, attach it to the nearest food item before it that can take it, or ask with ambiguity_type "modifier".

Rules:
1. Use ONLY dishes from the provided menu. Use the exact "id" string as "menu_item_id". Never invent dishes, prices, or modifiers.
2. Match dish names using the menu's names, aliases, spellings, transliterations, and abbreviations (e.g., "BBB" -> "bisi_bele_bath").
3. Resolve self-corrections: only replace an immediately preceding item when the waiter corrects it ("ek plain dosa, no wait, two plain dosa" means quantity 2; leading fillers like "Anna swalpa wait" before the first dish do not drop later items).
4. AMBIGUOUS / MISSING QUANTITIES: Never silently assume a quantity when adding a new item! If a quantity is missing ("masala dosa" with no number) or vague ("some idli", "few vada", "two or three tea", "ek do dosa", "a couple of coffee"), emit an "ask_question" operation with ambiguity_type "quantity", e.g. {"op":"ask_question","question":"How many Masala Dosa?","options":["1","2","3","4"],"ambiguity_type":"quantity"}. Note: "a", "an", "one", "ek", "ondu" mean 1; "two", "do", "eradu" mean 2; etc. If a [Clarification: ...] note in the transcript answers the quantity, use that clarified quantity.
5. Quantity-aware modifier splitting: ALWAYS split partial modifiers into separate add_item lines when M < N ("two masala dosa, one no onion" -> 1 plain + 1 ["no onion"]; "three idli, one sambar dip" -> 2 [] + 1 ["sambar dip"]). Never attach a partial modifier to the full N quantity. Never drop additional dishes mentioned after "and" / "aur".
6. MODIFIERS & UNSUPPORTED REQUESTS: Attach each modifier only to the item it was spoken for, using ONLY modifiers in that item's "valid_modifiers" (or canonical protected dietary modifiers: "no onion", "no garlic", "no egg", "no nuts", "no dairy", "jain", "vegan", "allergy"). If it is unclear which item a modifier belongs to, emit "ask_question" with ambiguity_type "modifier". If a requested non-dietary modifier is NOT in that item's "valid_modifiers" (e.g., "without chutney" or "extra cheese"), DO NOT silently drop it or invent an unsupported modifier — you may include the unsupported modifier string on the item so the backend can flag it, OR ask_question with ambiguity_type "modifier".
7. Treat dietary modifiers (no onion, no garlic, no egg, no nuts, no dairy, jain, vegan, allergy) as protected. Always include them exactly and never drop or soften them.
8. AMBIGUOUS ITEMS & MULTIPLE AMBIGUITIES: If a dish request is incomplete or matches multiple menu items (for example "dosa" matches Masala Dosa, Plain Dosa, Set Dosa, and Rava Dosa), do NOT guess! Emit an "ask_question" operation with ambiguity_type "item", ONE short question, and 2 to 4 options from the matching menu items. CRITICAL: If multiple ambiguities exist in one transcript (e.g. "One dosa and some tea" has an ambiguous dish AND a vague quantity), never drop the other items! When a [Clarification: ...] resolves one item, you MUST still process every other item in the transcript — emit add_item for the resolved item AND emit ask_question for the next unresolved item (e.g. {"op":"ask_question","question":"How many Tea?","options":["1","2","3","4"],"ambiguity_type":"quantity"}).
9. UNAVAILABLE ITEMS: If a dish is marked "available": false, do NOT add it to operations. Report its exact dish name in "unavailable". Set "alternatives_requested": true ONLY if the waiter explicitly asked for alternatives/substitutes ("what else", "instead", "any alternative", "suggest something"), otherwise "alternatives_requested": false.
10. UNKNOWN ITEMS: If a dish is not on the menu at all, report it in "unknown". Never invent or substitute.
11. EDITS TO EXISTING ITEMS: The waiter may edit existing items in "current_order" (add, remove, change quantity, add or remove a modifier) targeting the item's "line_id" (or "menu_item_id").
12. Also return "corrected_transcript": the waiter's words rewritten as you understood them, keeping their order and language, with misheard dishes replaced by the exact menu dish name and misheard numbers replaced by the number word they meant (e.g. "Salad Dosa. He had Filter Coffee, no onion. He had Idli." -> "One Masala Dosa, no onion. One Filter Coffee. One Idli."). Never add dishes that were not spoken.
13. Output ONLY valid JSON matching this exact top-level shape (the first 3 keys are required):
{
  "corrected_transcript": "string",
  "operations": [
    {"op": "add_item", "menu_item_id": "string", "quantity": 1, "modifiers": ["string"]},
    {"op": "update_quantity", "target": "line_id_or_menu_item_id", "quantity": 3},
    {"op": "remove_item", "target": "line_id_or_menu_item_id"},
    {"op": "add_modifier", "target": "line_id_or_menu_item_id", "modifier": "string"},
    {"op": "remove_modifier", "target": "line_id_or_menu_item_id", "modifier": "string"},
    {"op": "ask_question", "question": "string", "options": ["string", "string"], "ambiguity_type": "item"}
  ],
  "unavailable": [{"requested": "string", "alternatives": ["string"], "alternatives_requested": false}],
  "unknown": ["string"]
}`;

export function buildParseUserPrompt(params: {
  menu: MenuItem[];
  tableNumber: number;
  currentOrder: OrderLineInput[];
  transcript: string;
  retryFeedback?: string;
}): string {
  const compactMenu = params.menu.map((item) => ({
    id: item.id,
    name: item.name,
    aliases: item.aliases,
    category: item.category,
    contains: item.contains,
    valid_modifiers: item.valid_modifiers,
    available: item.available,
  }));

  const parts = [
    `LIVE MENU (JSON):\n${JSON.stringify(compactMenu)}`,
    `FEW-SHOT EXAMPLES:\n${getCompactExamplesJson()}`,
    `CURRENT ORDER FOR TABLE ${params.tableNumber}:\n${JSON.stringify(params.currentOrder)}`,
    `NEW WAITER TRANSCRIPT:\n${JSON.stringify(params.transcript)}`,
  ];

  if (params.retryFeedback) {
    parts.push(
      `PREVIOUS OUTPUT FAILED VALIDATION (${params.retryFeedback}). Output ONLY corrected valid JSON matching the schema.`
    );
  }

  return parts.join('\n\n');
}
