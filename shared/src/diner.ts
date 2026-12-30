/**
 * Diner-facing AI ordering: the contract between the diner's phone and the server.
 * The diner scans the table QR, talks to the AI food assistant in their language,
 * builds a cart, places the order (it lands on the kitchen display), tracks it,
 * gets the bill, leaves feedback and can opt in to WhatsApp loyalty.
 */
import { z } from 'zod';
import type { MenuItem, ParseOperation, TicketItemStatus } from './types.js';

export const DINER_LANGUAGES = ['en', 'hi', 'kn', 'ta', 'te', 'ml'] as const;
export type DinerLanguage = (typeof DINER_LANGUAGES)[number];

export const DINER_LANGUAGE_INFO: Record<DinerLanguage, { name: string; english: string; sttCode: string }> = {
  en: { name: 'English', english: 'English', sttCode: 'en-IN' },
  hi: { name: 'हिंदी', english: 'Hindi', sttCode: 'hi-IN' },
  kn: { name: 'ಕನ್ನಡ', english: 'Kannada', sttCode: 'kn-IN' },
  ta: { name: 'தமிழ்', english: 'Tamil', sttCode: 'ta-IN' },
  te: { name: 'తెలుగు', english: 'Telugu', sttCode: 'te-IN' },
  ml: { name: 'മലയാളം', english: 'Malayalam', sttCode: 'ml-IN' },
};

/** 0 mild, 1 medium, 2 hot */
export type SpiceLevel = 0 | 1 | 2;

/**
 * Allergens and diet flags, worked out from each dish's ingredient list so the
 * menu, the dish card and the assistant all warn about the same things.
 * `avoid` is the preference tag the assistant uses for it.
 */
export const ALLERGENS = [
  { id: 'peanuts', label: 'Peanuts', avoid: 'nuts', match: /\bpeanuts?\b|groundnut/ },
  { id: 'tree_nuts', label: 'Tree nuts', avoid: 'nuts', match: /\b(cashews?|almonds?|pistachios?|walnuts?)\b/ },
  { id: 'dairy', label: 'Dairy', avoid: 'dairy', match: /\b(milk|curd|ghee|butter|paneer|cream|buttermilk|yogurt|khoa)\b/ },
  { id: 'gluten', label: 'Gluten', avoid: 'gluten', match: /\b(wheat|maida|semolina|rava|bun|parotta|barley)\b/ },
  { id: 'egg', label: 'Egg', avoid: 'egg', match: /\beggs?\b/ },
  { id: 'mustard', label: 'Mustard', avoid: 'mustard', match: /\bmustard\b/ },
  { id: 'sesame', label: 'Sesame', avoid: 'sesame', match: /\b(sesame|til|gingelly)\b/ },
] as const;
export type AllergenId = (typeof ALLERGENS)[number]['id'];

export const DIET_FLAGS = [
  { id: 'onion', label: 'Onion', match: /\bonions?\b/ },
  { id: 'garlic', label: 'Garlic', match: /\bgarlic\b/ },
  { id: 'coconut', label: 'Coconut', match: /\bcoconut\b/ },
] as const;
export type DietFlagId = (typeof DIET_FLAGS)[number]['id'];

/** Ingredients that carry an allergen, for highlighting in the ingredient list. */
export function allergenOfIngredient(ingredient: string): AllergenId | null {
  const text = ingredient.toLowerCase();
  return ALLERGENS.find((a) => a.match.test(text))?.id ?? null;
}

export function allergensOf(ingredients: string[], contains: readonly string[] = []): AllergenId[] {
  const text = ingredients.join(', ').toLowerCase();
  const found = new Set<AllergenId>(ALLERGENS.filter((a) => a.match.test(text)).map((a) => a.id));
  if (contains.includes('egg')) found.add('egg');
  return ALLERGENS.map((a) => a.id).filter((id) => found.has(id));
}

export function dietFlagsOf(ingredients: string[]): DietFlagId[] {
  const text = ingredients.join(', ').toLowerCase();
  return DIET_FLAGS.filter((d) => d.match.test(text)).map((d) => d.id);
}

/** Said on every dish card: the kitchen is shared, and a recipe is not a guarantee. */
export const ALLERGY_KITCHEN_NOTE =
  'Cooked in one kitchen with nuts, dairy, gluten and mustard. Sambar and tempering use asafoetida (hing), which is often mixed with wheat flour. If an allergy is serious, ask staff to check with the cook before you order.';

/** The menu as the diner sees it: the kitchen fields plus what explains the dish. */
export interface DinerMenuItem extends MenuItem {
  description: string;
  ingredients: string[];
  preparation: string;
  spice_level: SpiceLevel;
  is_veg: boolean;
  protein_level: number;
  tags: string[];
  /** Worked out from ingredients: always shown on the dish */
  allergens: AllergenId[];
  diet_flags: DietFlagId[];
}

export interface CartLine {
  line_id: string;
  menu_item_id: string;
  quantity: number;
  modifiers: string[];
}

/** What the assistant remembers about the table across turns, and enforces. */
export interface DinerPreferences {
  veg_only?: boolean;
  /** Ingredient tags to keep out: onion, garlic, egg, nuts, dairy, gluten, coconut */
  avoid?: string[];
  max_spice?: SpiceLevel;
  budget?: number;
}

export type SessionStatus = 'open' | 'ordered' | 'closed';

export interface TableSession {
  id: string;
  table_number: number;
  language: DinerLanguage;
  status: SessionStatus;
  cart: CartLine[];
  order_note: string;
  preferences: DinerPreferences;
  ticket_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CartSummary {
  lines: Array<CartLine & { name: string; unit_price: number; line_total: number }>;
  item_count: number;
  subtotal: number;
}

export interface SessionView {
  session: TableSession;
  cart: CartSummary;
  order: OrderView | null;
}

export type AssistantIntent =
  | 'greeting'
  | 'recommend'
  | 'dish_info'
  | 'add_to_cart'
  | 'modify_cart'
  | 'place_order'
  | 'order_status'
  | 'bill'
  | 'call_staff'
  | 'other';

export interface DishRecommendation {
  menu_item_id: string;
  name: string;
  price: number;
  /** Why it fits what the diner asked, in the diner's language */
  reason: string;
}

export type ServiceRequestKind = 'call_staff' | 'water' | 'bill' | 'allergy_check' | 'cutlery' | 'other';

export interface AssistantReply {
  /** What the assistant says, in the session's language */
  reply: string;
  intent: AssistantIntent;
  recommendations: DishRecommendation[];
  /** A dish the diner asked about, for the client to open its detail card */
  dish_info_id: string | null;
  /** Cart changes the assistant made (already applied to the returned cart) */
  applied_operations: ParseOperation[];
  /** A question back to the diner, with tappable answers */
  question: { text: string; options: string[] } | null;
  /** The diner asked to order: the client shows a confirm step; nothing is sent yet */
  confirm_order: boolean;
  /** A person was called for the table */
  service_request: { id: string; kind: ServiceRequestKind } | null;
  /** Short follow-ups to show as chips, in the diner's language */
  suggestions: string[];
  /** For voice: what was heard */
  heard?: string;
  /** The reply spoken by Sarvam Bulbul, when asked for (speak: true, or any voice message) */
  speech?: { audio_base64: string; mime: 'audio/mpeg'; voice: string } | null;
  /** Why there is no speech, if it was asked for and failed; the text reply still stands */
  speech_error?: string;
  cart: CartSummary;
  preferences: DinerPreferences;
  provider: 'gemini' | 'deepseek' | 'rules';
  /**
   * The language the reply is in. With automatic language detection the assistant answers in
   * the language the diner spoke, which can differ from the table's chosen language.
   */
  language?: DinerLanguage;
}

/** The order as the diner follows it. */
export const ORDER_STAGES = ['placed', 'preparing', 'ready', 'served'] as const;
export type OrderStage = 'placed' | 'preparing' | 'ready' | 'served' | 'closed';

export interface OrderView {
  ticket_id: string;
  order_code: string;
  table_number: number;
  stage: OrderStage;
  /** Index into ORDER_STAGES: placed, preparing, ready (at the pass), served */
  stage_index: number;
  placed_at: string;
  /** Rough minutes left, from what is still cooking. Not a promise from the kitchen. */
  estimate_minutes: number | null;
  items: Array<{
    id: string;
    menu_item_id: string;
    name: string;
    quantity: number;
    modifiers: string[];
    status: TicketItemStatus;
    unit_price: number;
  }>;
  note: string;
  has_feedback: boolean;
}

export interface BillLine {
  menu_item_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  amount: number;
}

export interface Bill {
  ticket_id: string;
  bill_number: string;
  table_number: number;
  restaurant: string;
  issued_at: string;
  lines: BillLine[];
  subtotal: number;
  cgst: number;
  sgst: number;
  round_off: number;
  total: number;
  gst_rate_percent: number;
}

export interface ServiceRequest {
  id: string;
  table_number: number;
  session_id: string | null;
  kind: ServiceRequestKind;
  note: string;
  status: 'open' | 'acknowledged' | 'done';
  created_at: string;
  updated_at: string;
}

export interface LoyaltyStatus {
  phone_masked: string;
  whatsapp_opt_in: boolean;
  points: number;
  visits: number;
  points_this_order: number;
}

export interface InsightsReport {
  range_days: number;
  orders: number;
  diner_orders: number;
  revenue: number;
  average_order_value: number;
  top_dishes: Array<{ menu_item_id: string; name: string; quantity: number; revenue: number }>;
  rating: { average: number | null; count: number; distribution: Record<'1' | '2' | '3' | '4' | '5', number> };
  recent_comments: Array<{ rating: number; comment: string; created_at: string }>;
  assistant: {
    conversations: number;
    messages: number;
    intents: Record<string, number>;
    languages: Record<string, number>;
    most_recommended: Array<{ menu_item_id: string; name: string; times: number }>;
    /** Of sessions that talked to the assistant, how many placed an order */
    conversion_rate: number | null;
  };
  busiest_hours: Array<{ hour: number; orders: number }>;
  open_service_requests: number;
  loyalty_members: number;
}

/* ------------------------------ request schemas ------------------------------ */

export const DinerLanguageSchema = z.enum(DINER_LANGUAGES);

export const StartSessionSchema = z.object({
  table_number: z.number().int().positive().max(999),
  /** The token printed in the table's QR code */
  token: z.string().max(64).optional(),
  language: DinerLanguageSchema.optional(),
});

export const PreferencesInputSchema = z.object({
  veg_only: z.boolean().optional(),
  avoid: z.array(z.string().min(1).max(30)).max(12).optional(),
  max_spice: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullable().optional(),
  budget: z.number().int().positive().max(5000).nullable().optional(),
});

export const UpdateSessionSchema = z.object({
  language: DinerLanguageSchema.optional(),
  order_note: z.string().max(250).optional(),
  /** Set from the menu's diet and allergy filter; replaces what the table had */
  preferences: PreferencesInputSchema.optional(),
});

/* ------------------------------ reviews ------------------------------ */

export interface RestaurantReview {
  id: string;
  author: string;
  /** Profile photo from the review source, when it gives one */
  author_photo: string | null;
  author_meta: string;
  rating: number;
  text: string;
  relative_time: string;
  /** Menu item ids the review talks about */
  dishes: string[];
  language: string;
}

export interface ReviewsPayload {
  /** google: live from Google Maps (Places API). sample: written for the demo, shown as such. */
  source: 'google' | 'sample';
  place: { name: string; rating: number; total: number; maps_url: string | null };
  reviews: RestaurantReview[];
  /** What diners said on SmartDine (feedback after a meal) */
  smartdine: { average: number | null; count: number };
}

export const CartLineInputSchema = z.object({
  line_id: z.string().max(64).optional(),
  menu_item_id: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(50),
  modifiers: z.array(z.string().min(1).max(60)).max(8).default([]),
});

export const ReplaceCartSchema = z.object({
  lines: z.array(CartLineInputSchema).max(40),
  order_note: z.string().max(250).optional(),
});

export const AddToCartSchema = CartLineInputSchema.omit({ line_id: true });

export const AssistantMessageSchema = z.object({
  message: z.string().trim().min(1).max(500),
  /** Tapped a suggestion chip, or spoke it and checked the words before sending */
  via: z.enum(['text', 'chip', 'voice']).optional(),
  /** Also return the reply as speech (Sarvam text-to-speech) */
  speak: z.boolean().optional(),
  /** Answer in this language: the one the diner was heard speaking, if not the table's */
  language: DinerLanguageSchema.optional(),
});

export const SpeechRequestSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  /** Read it in this language instead of the table's (a reply given in another language) */
  language: z.enum(DINER_LANGUAGES).optional(),
});

export const FeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(500).default(''),
});

export const ServiceRequestCreateSchema = z.object({
  session_id: z.string().uuid(),
  kind: z.enum(['call_staff', 'water', 'bill', 'allergy_check', 'cutlery', 'other']),
  note: z.string().max(200).default(''),
});

export const ServiceRequestUpdateSchema = z.object({
  status: z.enum(['acknowledged', 'done']),
});

export const LoyaltyOptInSchema = z.object({
  /** Indian mobile numbers may be given as 10 digits; anything else in E.164 */
  phone: z.string().trim().min(10).max(16),
  name: z.string().trim().max(60).default(''),
  /** Must be true: we only store a number the diner chose to give for WhatsApp */
  whatsapp_consent: z.literal(true),
});

/* ------------------------- assistant model output ---------------------------- */

/** What the language model must return; validated loosely, then sanitised against the menu. */
export const AssistantModelOutputSchema = z.object({
  reply: z.string().min(1).max(1200),
  intent: z
    .enum(['greeting', 'recommend', 'dish_info', 'add_to_cart', 'modify_cart', 'place_order', 'order_status', 'bill', 'call_staff', 'other'])
    .catch('other'),
  recommendations: z
    .array(z.object({ menu_item_id: z.string(), reason: z.string().max(200).default('') }))
    .max(8)
    .catch([]),
  dish_info_id: z.string().nullable().catch(null),
  /** Every dish id the reply text names, in any script: the server checks them against allergies */
  mentioned: z.array(z.string()).max(12).catch([]),
  operations: z.array(z.unknown()).max(12).catch([]),
  preferences: z
    .object({
      veg_only: z.boolean().optional(),
      avoid: z.array(z.string()).max(10).optional(),
      max_spice: z.number().int().min(0).max(2).optional(),
      budget: z.number().positive().max(100000).optional(),
    })
    .partial()
    .catch({}),
  confirm_order: z.boolean().catch(false),
  staff_request: z
    .object({
      kind: z.enum(['call_staff', 'water', 'bill', 'allergy_check', 'cutlery', 'other']),
      note: z.string().max(200).default(''),
    })
    .nullable()
    .catch(null),
  suggestions: z.array(z.string().max(60)).max(4).catch([]),
});
export type AssistantModelOutput = z.infer<typeof AssistantModelOutputSchema>;
