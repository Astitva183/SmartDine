import {
  AssistantModelOutputSchema,
  ParseOperationSchema,
  type AssistantIntent,
  type CartLine,
  type DinerLanguage,
  type DinerMenuItem,
  type DinerPreferences,
  type DishRecommendation,
  type OrderView,
  type ParseOperation,
  type ServiceRequestKind,
  type TableSession,
} from '@smartdine/shared';
import { hasLlmConfig, type ServerEnv } from '../env.js';
import { callGeminiJson } from '../llm/geminiParser.js';
import { runServerDemoParse } from '../llm/demoParser.js';
import { validateAndSanitizeParseResponse } from '../llm/parseService.js';
import { buildAssistantSystemPrompt, buildAssistantUserPrompt } from './assistantPrompt.js';
import { applyCartOperations, cartAsOrderLines, summariseCart } from './cart.js';
import { containsAvoided, normaliseAvoid } from './menuDetails.js';
import { fitsPreferences, mergePreferences, preferencesFromQuery, readQuery, recommendByRules } from './recommender.js';
import { DEFAULT_SUGGESTIONS, say, SPICE_WORDS, STAGE_WORDS } from './strings.js';

export interface AssistantContext {
  env: ServerEnv;
  restaurant: string;
  session: TableSession;
  menu: DinerMenuItem[];
  history: Array<{ role: 'diner' | 'assistant'; content: string }>;
  order: OrderView | null;
}

/** Everything one assistant turn decided; the route saves it and builds the reply. */
export interface AssistantTurn {
  reply: string;
  intent: AssistantIntent;
  recommendations: DishRecommendation[];
  dish_info_id: string | null;
  applied_operations: ParseOperation[];
  question: { text: string; options: string[] } | null;
  confirm_order: boolean;
  staff_request: { kind: ServiceRequestKind; note: string } | null;
  suggestions: string[];
  cart: CartLine[];
  preferences: DinerPreferences;
  provider: 'gemini' | 'deepseek' | 'rules';
}

const menuMap = (menu: DinerMenuItem[]) => new Map(menu.map((m) => [m.id, m]));

/**
 * Validates cart operations against the menu and the cart (the same checks the kitchen
 * order path uses), adds "no X" notes for ingredients the table avoids, and applies them.
 */
export function applyAssistantOperations(
  rawOps: unknown[],
  menu: DinerMenuItem[],
  cart: CartLine[],
  prefs: DinerPreferences,
  message: string,
  rawUnavailable: Array<{ requested: string; alternatives: string[]; alternatives_requested?: boolean }> = []
) {
  const typed = rawOps.flatMap((op) => {
    const parsed = ParseOperationSchema.safeParse(op);
    return parsed.success ? [parsed.data as ParseOperation] : [];
  });
  const clean = validateAndSanitizeParseResponse(
    { operations: typed, unavailable: rawUnavailable, unknown: [] },
    menu,
    cartAsOrderLines(cart),
    message
  );

  const byId = menuMap(menu);
  const avoid = prefs.avoid ?? [];
  const ops = clean.operations.map((op) => {
    if (op.op !== 'add_item' || avoid.length === 0) return op;
    const item = byId.get(op.menu_item_id);
    if (!item) return op;
    const extra = avoid
      .map((a) => item.valid_modifiers.find((m) => m.toLowerCase() === `no ${a}`))
      .filter((m): m is string => Boolean(m) && !op.modifiers.some((existing) => existing.toLowerCase() === m!.toLowerCase()));
    return extra.length ? { ...op, modifiers: [...op.modifiers, ...extra] } : op;
  });

  const ask = ops.find((o): o is Extract<ParseOperation, { op: 'ask_question' }> => o.op === 'ask_question');
  const changes = ops.filter((o) => o.op !== 'ask_question');
  return {
    applied: changes,
    cart: applyCartOperations(cart, changes),
    question: ask ? { text: ask.question, options: ask.options } : null,
    unavailable: clean.unavailable,
  };
}

/** Recommendations must exist, be available and fit the table's preferences. */
export function sanitiseRecommendations(
  recs: Array<{ menu_item_id: string; reason: string }>,
  menu: DinerMenuItem[],
  prefs: DinerPreferences
): DishRecommendation[] {
  const byId = menuMap(menu);
  const seen = new Set<string>();
  const out: DishRecommendation[] = [];
  for (const r of recs) {
    const item = byId.get(r.menu_item_id);
    if (!item || seen.has(item.id) || !fitsPreferences(item, prefs)) continue;
    seen.add(item.id);
    out.push({ menu_item_id: item.id, name: item.name, price: item.price, reason: r.reason.trim() });
    if (out.length === 4) break;
  }
  return out;
}

const ALLERGY_CHECK_ASKED = /severe|serious|anaphyla|dangerous|life|check with|ask the (chef|kitchen)|confirm with|call (someone|staff)|गंभीर|ಗಂಭೀರ/i;

function breaksDietOrAllergy(item: DinerMenuItem, prefs: DinerPreferences): boolean {
  if (prefs.veg_only && !item.is_veg) return true;
  if (prefs.max_spice !== undefined && item.spice_level > prefs.max_spice) return true;
  return containsAvoided(item, prefs.avoid ?? []);
}

/**
 * The model's sentence must not push a dish the table cannot eat. If the reply names a
 * dish that breaks the table's diet or allergies (and the diner did not ask about that
 * dish), replace it with a plain line over the safe recommendations.
 */
export function guardReply(
  reply: string,
  ctx: Pick<AssistantContext, 'menu' | 'session'>,
  prefs: DinerPreferences,
  recommendations: DishRecommendation[],
  dishInfoId: string | null
): string {
  const lower = reply.toLowerCase();
  const unsafe = ctx.menu.find(
    (m) => m.id !== dishInfoId && breaksDietOrAllergy(m, prefs) && m.available && lower.includes(m.name.toLowerCase())
      && !ctx.session.cart.some((l) => l.menu_item_id === m.id)
  );
  if (!unsafe) return reply;
  const lang = ctx.session.language;
  return recommendations.length ? `${say(lang, 'found')} ${recommendations.map((r) => r.name).join(', ')}.` : say(lang, 'none');
}

async function geminiTurn(ctx: AssistantContext, message: string): Promise<AssistantTurn> {
  const byId = menuMap(ctx.menu);
  const raw = await callGeminiJson(
    ctx.env,
    buildAssistantSystemPrompt(ctx.restaurant),
    buildAssistantUserPrompt({
      language: ctx.session.language,
      tableNumber: ctx.session.table_number,
      menu: ctx.menu,
      preferences: ctx.session.preferences,
      cart: summariseCart(ctx.session.cart, byId),
      order: ctx.order,
      history: ctx.history.slice(-8),
      message,
    }),
    { temperature: 0.35, timeoutMs: 12_000 }
  );
  const parsed = AssistantModelOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error('Assistant returned an unexpected shape');
  const out = parsed.data;

  const said = out.preferences;
  const prefs = mergePreferences(ctx.session.preferences, {
    ...(said.veg_only !== undefined ? { veg_only: said.veg_only } : {}),
    ...(said.budget !== undefined ? { budget: said.budget } : {}),
    ...(said.max_spice !== undefined ? { max_spice: Math.max(0, Math.min(2, said.max_spice)) as 0 | 1 | 2 } : {}),
    ...(said.avoid ? { avoid: normaliseAvoid(said.avoid) } : {}),
  });
  const ops = applyAssistantOperations(out.operations, ctx.menu, ctx.session.cart, prefs, message);
  const dishInfo = out.dish_info_id && byId.has(out.dish_info_id) ? out.dish_info_id : null;
  let recommendations = sanitiseRecommendations(out.recommendations, ctx.menu, prefs);
  // A dish the table cannot eat may have been named in the words or chips, in any script:
  // the model's own recommendations and its "mentioned" list say which dishes those were
  const inCart = new Set(ops.cart.map((l) => l.menu_item_id));
  const unsafeNamed = [...out.recommendations.map((r) => r.menu_item_id), ...out.mentioned].some((id) => {
    const item = byId.get(id);
    return item && id !== dishInfo && !inCart.has(id) && breaksDietOrAllergy(item, prefs);
  });
  const lang = ctx.session.language;
  const safeLine = recommendations.length ? `${say(lang, 'found')} ${recommendations.map((r) => r.name).join(', ')}.` : say(lang, 'none');
  const reply = unsafeNamed ? safeLine : guardReply(out.reply.trim(), ctx, prefs, recommendations, dishInfo);
  const suggestions = unsafeNamed ? DEFAULT_SUGGESTIONS[lang] : out.suggestions.filter((s) => s.trim()).slice(0, 4);

  // Collect unavailable dishes either stripped from operations OR requested in the diner's message
  const unavailableEntries = [...ops.unavailable];
  const seenUnavailable = new Set(unavailableEntries.map((u) => u.requested.toLowerCase()));
  const orderingTurn = out.confirm_order || out.intent === 'add_to_cart' || out.intent === 'modify_cart' || out.intent === 'place_order' || ops.applied.length > 0;
  if (orderingTurn) {
    for (const d of findDishes(message, ctx.menu)) {
      if (!d.available && !seenUnavailable.has(d.name.toLowerCase())) {
        seenUnavailable.add(d.name.toLowerCase());
        unavailableEntries.push({
          requested: d.name,
          alternatives: safeAlternativesFor([d.name], ctx.menu, prefs).map((m) => m.name),
        });
      }
    }
  }

  // Staff are called for an allergy check only when the diner asks for one or calls it severe
  const staff =
    out.staff_request?.kind === 'allergy_check' && !ALLERGY_CHECK_ASKED.test(message) ? null : out.staff_request;

  // The order summary quotes the server's cart total, never the model's arithmetic
  const confirm = out.confirm_order && ops.cart.length > 0 && !ops.question;
  const summary = summariseCart(ops.cart, byId);
  let finalReply = reply;

  if (confirm) {
    const parts: string[] = [];
    if (unavailableEntries.length > 0) {
      const soldOut = formatSoldOutNotice(unavailableEntries, ctx.menu, prefs, lang);
      parts.push(soldOut.text);
      if (recommendations.length === 0) recommendations = soldOut.recs;
    }
    const added = ops.applied.filter((o): o is Extract<ParseOperation, { op: 'add_item' }> => o.op === 'add_item');
    if (added.length > 0) {
      parts.push(
        say(lang, 'added', {
          items: added
            .map((a) => `${a.quantity}× ${byId.get(a.menu_item_id)?.name ?? a.menu_item_id}${a.modifiers.length ? ` (${a.modifiers.join(', ')})` : ''}`)
            .join(', '),
        })
      );
    }
    parts.push(say(lang, 'confirm', { count: summary.item_count, total: summary.subtotal }));
    finalReply = parts.join(' ');
  } else if (ops.unavailable.length > 0) {
    // Model tried to add an unavailable dish; ensure the reply honestly reports it while keeping available additions
    const soldOut = formatSoldOutNotice(ops.unavailable, ctx.menu, prefs, lang);
    const added = ops.applied.filter((o): o is Extract<ParseOperation, { op: 'add_item' }> => o.op === 'add_item');
    const parts: string[] = [soldOut.text];
    if (added.length > 0) {
      parts.push(
        say(lang, 'added', {
          items: added
            .map((a) => `${a.quantity}× ${byId.get(a.menu_item_id)?.name ?? a.menu_item_id}${a.modifiers.length ? ` (${a.modifiers.join(', ')})` : ''}`)
            .join(', '),
        })
      );
    }
    finalReply = parts.join(' ');
    if (recommendations.length === 0) recommendations = soldOut.recs;
  }

  return {
    reply: finalReply,
    intent: out.intent,
    recommendations,
    dish_info_id: dishInfo,
    applied_operations: ops.applied,
    question: ops.question,
    confirm_order: confirm,
    staff_request: staff,
    suggestions,
    cart: ops.cart,
    preferences: prefs,
    provider: ctx.env.llmProvider === 'deepseek' ? 'deepseek' : 'gemini',
  };
}

/** Finds all distinct dishes named in a message, longest name or alias first. */
function findDishes(message: string, menu: DinerMenuItem[]): DinerMenuItem[] {
  const q = ` ${message.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ')} `;
  const names = menu
    .flatMap((m) => [
      { n: m.name.toLowerCase(), m, primary: true },
      ...m.aliases.map((a) => ({ n: a.toLowerCase(), m, primary: false })),
    ])
    .filter((x) => x.n.length >= 3)
    .sort((a, b) => b.n.length - a.n.length || Number(b.primary) - Number(a.primary));

  const seen = new Set<string>();
  const matched: DinerMenuItem[] = [];
  let remaining = q;
  for (const entry of names) {
    if (seen.has(entry.m.id)) continue;
    if (remaining.includes(` ${entry.n} `)) {
      seen.add(entry.m.id);
      matched.push(entry.m);
      remaining = remaining.replaceAll(` ${entry.n} `, ' ');
    }
  }
  return matched;
}

function findDish(message: string, menu: DinerMenuItem[]) {
  return findDishes(message, menu)[0] ?? null;
}

function safeAlternativesFor(
  unavailableNames: string[],
  menu: DinerMenuItem[],
  prefs: DinerPreferences
): DinerMenuItem[] {
  const byLower = new Map(menu.map((m) => [m.name.toLowerCase(), m]));
  const categories = new Set(
    unavailableNames
      .map((n) => byLower.get(n.toLowerCase())?.category)
      .filter((c): c is string => Boolean(c))
  );
  const candidates = menu.filter(
    (m) => m.available && (categories.size === 0 || categories.has(m.category)) && fitsPreferences(m, prefs)
  );
  return (candidates.length ? candidates : menu.filter((m) => fitsPreferences(m, prefs))).slice(0, 3);
}

function formatSoldOutNotice(
  unavailable: Array<{ requested: string; alternatives: string[] }>,
  menu: DinerMenuItem[],
  prefs: DinerPreferences,
  lang: DinerLanguage
): { text: string; recs: DishRecommendation[] } {
  const safeAlts = safeAlternativesFor(
    unavailable.map((u) => u.requested),
    menu,
    prefs
  );
  const altNames = safeAlts.map((m) => m.name);
  const lines = unavailable.map(
    (u) =>
      `${u.requested}: ${say(lang, 'soldOut')}${altNames.length ? ` (${altNames.join(', ')})` : ''}`
  );
  const recs: DishRecommendation[] = safeAlts.map((m) => ({
    menu_item_id: m.id,
    name: m.name,
    price: m.price,
    reason: `₹${m.price}`,
  }));
  return { text: lines.join(' '), recs };
}

const QUANTITY_WORD = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|chaar|char|paanch|chhe|saat|aath|nau|das|ondu|eradu|mooru|naalku|aidu|aaru|elu|entu|ombattu|hatthu)\b/i;
const VAGUE_QTY_WORD = /\b(some|few|couple|several|two or three|ek do|do teen|one or two|2-3|1-2|thoda|swalpa)\b/i;
const CONFIRM_ORDER_RE = /(?:place (?:the |my )?order|order (?:it|now)|checkout|check out|confirm|that'?s all|thats all|that'?s it|thats it|bas itna|\baur bas\b|send (?:it|the order))|(?:^|[\s,])bas[.!?]*$/i;

/** Diners rarely say "one" for every dish: default bare dish clauses to quantity 1 while preserving vague/modifier/edit clauses. */
function defaultMissingClauseQuantities(message: string, menu: DinerMenuItem[]): string {
  const withA = message.replace(/\b(a|an)\b/gi, '1');
  // "set" is an edit word ("set tea to 2") but also starts a dish name: Set Dosa
  if (/remove|cancel|delete|change|make|update|\bset\b(?!\s+dos)/i.test(withA)) return withA;
  return withA
    .split(/\s*(,|\band\b|\baur\b)\s*/i)
    .map((part) => {
      if (!part || /^(,|\band\b|\baur\b)$/i.test(part)) return part;
      const hasDish = findDishes(part, menu).length > 0;
      if (!hasDish || QUANTITY_WORD.test(part) || VAGUE_QTY_WORD.test(part)) return part;
      return `1 ${part}`;
    })
    .join(' ')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The prototype's rule-based assistant, upgraded: used when Gemini is off or fails. */
export function rulesTurn(ctx: AssistantContext, message: string): AssistantTurn {
  const lang: DinerLanguage = ctx.session.language;
  const q = message.toLowerCase();
  const query = readQuery(message);
  const dishes = findDishes(message, ctx.menu);
  const dish = dishes[0] ?? null;
  const wantsChange = /\b(add|want|give|get|order|i'?ll have|i will have|bring|remove|cancel|delete|no more|instead|please|chahiye|beku|kodi)\b/.test(q) || QUANTITY_WORD.test(q) || /^(a|an)\b/.test(q);
  const multiDishOrder = dishes.length >= 2 && !query.asksForIdeas && !/\?$/.test(q);
  const explicitPref = /\b(allergic|allergy|avoid|jain|vegan|vegetarian|veg only|non[- ]?veg|don'?t eat|do not eat)\b/.test(q);
  // Only save "no <x>" as a permanent table preference when it isn't just a modifier on a dish order
  const queryPrefs = preferencesFromQuery(dish && (wantsChange || multiDishOrder) && !explicitPref ? { ...query, avoid: [] } : query);
  const prefs = mergePreferences(ctx.session.preferences, queryPrefs);
  const base: AssistantTurn = {
    reply: '',
    intent: 'other',
    recommendations: [],
    dish_info_id: null,
    applied_operations: [],
    question: null,
    confirm_order: false,
    staff_request: null,
    suggestions: DEFAULT_SUGGESTIONS[lang],
    cart: ctx.session.cart,
    preferences: prefs,
    provider: 'rules',
  };
  const byId = menuMap(ctx.menu);

  const staff: ServiceRequestKind | null = /\b(water|paani|pani|neeru|thanni)\b/.test(q)
    ? 'water'
    : /\b(bill|cheque|check please|pay|payment)\b/.test(q)
      ? 'bill'
      : /\b(spoon|cutlery|fork|plate|napkin|tissue)\b/.test(q)
        ? 'cutlery'
        : /\b(call|send|need)\b.*\b(waiter|staff|someone|person|manager|help)\b|\bhelp me\b/.test(q)
          ? 'call_staff'
          : null;
  if (staff) return { ...base, intent: staff === 'bill' ? 'bill' : 'call_staff', staff_request: { kind: staff, note: message.slice(0, 200) }, reply: say(lang, 'staff') };

  if (ctx.order && /where is|status|how long|kitna time|when will|ready yet|my food|my order/.test(q)) {
    const eta = ctx.order.estimate_minutes;
    const stage = STAGE_WORDS[lang][ctx.order.stage] ?? ctx.order.stage;
    return { ...base, intent: 'order_status', reply: say(lang, 'status', { stage }) + (eta ? ` (~${eta} min)` : '') };
  }

  if (dish && /what is|what's|whats|ingredient|tell me|explain|how is|spicy\?|made of|made with|contain|kya hai|kaisa|enu|ಏನು|என்ன|ఏమిటి|എന്ത്|\?$/.test(q) && !/\b(add|give|get|order|bring)\b/.test(q)) {
    return {
      ...base,
      intent: 'dish_info',
      dish_info_id: dish.id,
      reply: say(lang, 'info', {
        name: dish.name,
        description: dish.description,
        ingredients: dish.ingredients.slice(0, 6).join(', '),
        spice: SPICE_WORDS[lang][dish.spice_level],
      }),
    };
  }

  if (/^(hi|hello|hey|namaste|namaskara|namaskaram|vanakkam)\b/.test(q) && q.length < 30) {
    return { ...base, intent: 'greeting', reply: say(lang, 'hello') };
  }

  const wantsConfirm = CONFIRM_ORDER_RE.test(q);
  if (dish && (wantsChange || multiDishOrder)) {
    const text = defaultMissingClauseQuantities(message, ctx.menu);
    const parsed = runServerDemoParse(text, ctx.menu, cartAsOrderLines(ctx.session.cart));
    const ops = applyAssistantOperations(parsed.operations, ctx.menu, ctx.session.cart, prefs, message, parsed.unavailable);
    if (ops.question) {
      const soldOut = ops.unavailable.length ? formatSoldOutNotice(ops.unavailable, ctx.menu, prefs, lang) : null;
      return {
        ...base,
        intent: 'add_to_cart',
        applied_operations: ops.applied,
        cart: ops.cart,
        recommendations: soldOut?.recs ?? [],
        question: ops.question,
        reply: soldOut ? `${soldOut.text} ${ops.question.text}` : ops.question.text,
      };
    }
    if (ops.applied.length || ops.unavailable.length) {
      const added = ops.applied.filter((o): o is Extract<ParseOperation, { op: 'add_item' }> => o.op === 'add_item');
      const replyParts: string[] = [];
      let recs: DishRecommendation[] = [];

      if (ops.applied.length) {
        replyParts.push(
          added.length
            ? say(lang, 'added', { items: added.map((a) => `${a.quantity}× ${byId.get(a.menu_item_id)?.name}${a.modifiers.length ? ` (${a.modifiers.join(', ')})` : ''}`).join(', ') })
            : say(lang, 'removed')
        );
      }
      if (ops.unavailable.length) {
        const soldOut = formatSoldOutNotice(ops.unavailable, ctx.menu, prefs, lang);
        recs = soldOut.recs;
        replyParts.push(soldOut.text);
      }

      const confirm = wantsConfirm && ops.cart.length > 0;
      if (confirm) {
        const summary = summariseCart(ops.cart, byId);
        replyParts.push(say(lang, 'confirm', { count: summary.item_count, total: summary.subtotal }));
      }
      return {
        ...base,
        intent: confirm ? 'place_order' : added.length ? 'add_to_cart' : 'modify_cart',
        applied_operations: ops.applied,
        recommendations: recs,
        confirm_order: confirm,
        cart: ops.cart,
        reply: replyParts.join(' '),
      };
    }
  }

  if (wantsConfirm) {
    const cart = summariseCart(ctx.session.cart, byId);
    return cart.item_count
      ? { ...base, intent: 'place_order', confirm_order: true, reply: say(lang, 'confirm', { count: cart.item_count, total: cart.subtotal }) }
      : { ...base, intent: 'place_order', reply: say(lang, 'empty') };
  }

  if (dish && !dish.available && !query.asksForIdeas) {
    // Sold out: say so and offer the closest dishes from the same section
    const alternatives = ctx.menu.filter((m) => m.id !== dish.id && m.category === dish.category && fitsPreferences(m, prefs)).slice(0, 3);
    return {
      ...base,
      intent: 'recommend',
      recommendations: alternatives.map((m) => ({ menu_item_id: m.id, name: m.name, price: m.price, reason: `₹${m.price}` })),
      reply: `${dish.name}: ${say(lang, 'soldOut')}`,
    };
  }

  if (query.asksForIdeas || dish) {
    const r = recommendByRules(message, ctx.menu, prefs, lang);
    if (dish && !query.asksForIdeas) r.items = [{ item: dish, reason: r.items.find((x) => x.item.id === dish.id)?.reason ?? `₹${dish.price}` }];
    return {
      ...base,
      intent: 'recommend',
      recommendations: r.items.map(({ item, reason }) => ({ menu_item_id: item.id, name: item.name, price: item.price, reason })),
      reply: r.items.length ? say(lang, 'found') + (r.total ? ` ₹${r.total}` : '') : say(lang, 'none'),
    };
  }

  return { ...base, reply: say(lang, 'unknown') };
}

/** One assistant turn: Gemini when configured, the rules when it is off or fails. */
export async function runAssistantTurn(ctx: AssistantContext, message: string): Promise<AssistantTurn> {
  if (!ctx.env.demoMode && hasLlmConfig(ctx.env)) {
    try {
      return await geminiTurn(ctx, message);
    } catch (err) {
      console.warn(`[SmartDine Assistant] LLM failed, using rules: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return rulesTurn(ctx, message);
}
