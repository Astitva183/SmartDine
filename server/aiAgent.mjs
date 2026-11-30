import {
  LANGUAGE_MAP,
  MENU_CATEGORIES,
  RESTAURANT_INFO,
  SUPPORTED_LANGUAGE_CODES,
} from '../shared/menuData.mjs';
import { getApiKeys } from './requestKeys.mjs';
import {
  normalizeTableId,
  normalizeDietaryPrefs,
  getSession,
  updateSession,
  appendSessionHistory,
} from './store.mjs';
import {
  getDishDetails,
  searchMenu,
  findSimilarAvailableDishes,
  checkDishDietaryConflicts,
} from './menuService.mjs';
import {
  viewCart,
  addToCart,
  removeFromCart,
  updateCartQuantity,
  prepareOrderConfirmation,
  placeOrder,
  callWaiter,
} from './cartOrderService.mjs';
import {
  detectLanguage,
  extractDietaryPreferences,
  isExplicitConfirmationUtterance,
  isCancellationUtterance,
  formatDishDisplay,
  processFallbackTurn,
} from './fallbackNlu.mjs';

const LLM_TIMEOUT_MS = 10000;
const MAX_TOOL_ROUNDS = 5;
const GEMINI_CHAT_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
];
const SARVAM_CHAT_MODEL = 'sarvam-m';

const GEMINI_TOOL_DECLARATIONS = [
  {
    name: 'search_menu',
    description:
      'Search and filter available dishes from the restaurant menu. Automatically enforces table dietary preferences and availability.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Optional dish keyword or ingredient search term' },
        category: {
          type: 'STRING',
          description: `Optional category: ${MENU_CATEGORIES.join(', ')}`,
        },
        diet: { type: 'STRING', description: 'Optional diet filter: "veg" or "non-veg"' },
        maxPrice: { type: 'NUMBER', description: 'Maximum price in INR' },
        minPrice: { type: 'NUMBER', description: 'Minimum price in INR' },
        maxSpice: { type: 'INTEGER', description: 'Maximum spice level from 1 (mild) to 5 (very spicy)' },
        vegan: { type: 'BOOLEAN', description: 'Filter to vegan dishes only' },
        jainFriendly: { type: 'BOOLEAN', description: 'Filter to Jain-friendly dishes only' },
        noOnionGarlic: { type: 'BOOLEAN', description: 'Filter to dishes without onion or garlic' },
        excludeAllergens: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Allergens to exclude, e.g. ["peanuts", "dairy", "gluten", "cashews"]',
        },
      },
    },
  },
  {
    name: 'get_dish_details',
    description:
      'Fetch authoritative details for a single dish including price, availability, description, spice level, ingredients, and allergens.',
    parameters: {
      type: 'OBJECT',
      properties: {
        dishIdOrName: {
          type: 'STRING',
          description: 'Dish ID, English name, regional script name, or alias',
        },
      },
      required: ['dishIdOrName'],
    },
  },
  {
    name: 'add_to_cart',
    description:
      'Add an available dish to the table cart. Blocks sold-out items and returns similar available alternatives. Enforces dietary preferences.',
    parameters: {
      type: 'OBJECT',
      properties: {
        dishIdOrName: { type: 'STRING', description: 'Dish ID or name to add' },
        quantity: { type: 'INTEGER', description: 'Quantity to add (default 1)' },
        notes: { type: 'STRING', description: 'Optional preparation note' },
      },
      required: ['dishIdOrName'],
    },
  },
  {
    name: 'remove_from_cart',
    description: 'Remove an item completely or decrement its quantity in the table cart.',
    parameters: {
      type: 'OBJECT',
      properties: {
        dishIdOrName: { type: 'STRING', description: 'Dish ID or name currently in the cart' },
        quantity: {
          type: 'INTEGER',
          description: 'Optional quantity to remove; omit to remove the item completely',
        },
      },
      required: ['dishIdOrName'],
    },
  },
  {
    name: 'update_quantity',
    description: 'Set an exact quantity for an item already in the table cart (0 removes it).',
    parameters: {
      type: 'OBJECT',
      properties: {
        dishIdOrName: { type: 'STRING', description: 'Dish ID or name in cart' },
        quantity: { type: 'INTEGER', description: 'New quantity (0..50)' },
      },
      required: ['dishIdOrName', 'quantity'],
    },
  },
  {
    name: 'view_cart',
    description: 'View the current table cart with authoritative server prices and total.',
  },
  {
    name: 'prepare_order_confirmation',
    description:
      'Step 1 of order placement: snapshots the cart and server total and sets awaiting confirmation. Always read back exact items, quantities, and ₹ total to the customer and wait for explicit confirmation before calling place_order.',
  },
  {
    name: 'place_order',
    description:
      'Step 2 of order placement: submits the confirmed order to the kitchen. ONLY call when awaitingOrderConfirmation was already true before this turn and the customer explicitly confirmed.',
    parameters: {
      type: 'OBJECT',
      properties: {
        confirmed: {
          type: 'BOOLEAN',
          description: 'Must be true only after customer explicitly confirmed the readback.',
        },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'call_waiter',
    description: 'Alert restaurant staff to assist this table.',
    parameters: {
      type: 'OBJECT',
      properties: {
        reason: { type: 'STRING', description: 'Brief reason the guest wants a waiter' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'update_dietary_preferences',
    description: 'Persist dietary restrictions and allergies for this table session.',
    parameters: {
      type: 'OBJECT',
      properties: {
        vegetarian: { type: 'BOOLEAN' },
        vegan: { type: 'BOOLEAN' },
        jain: { type: 'BOOLEAN' },
        noOnionGarlic: { type: 'BOOLEAN' },
        addAllergies: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Allergens to add (e.g. peanuts, dairy, gluten, cashews)',
        },
        removeAllergies: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Allergens to remove',
        },
        clearAll: { type: 'BOOLEAN', description: 'Set true to clear all dietary restrictions' },
      },
    },
  },
];

function redactSecrets(text) {
  let out = String(text ?? '');
  const secrets = [getApiKeys().gemini, getApiKeys().sarvam].filter(
    (s) => s && s.trim().length >= 6
  );
  for (const secret of secrets) {
    out = out.split(secret.trim()).join('[REDACTED]');
  }
  return out;
}

function buildSystemPrompt({ tableId, language, session, cart, wasAwaitingConfirmation }) {
  const langInfo = LANGUAGE_MAP[language] || LANGUAGE_MAP.en;
  return [
    `You are the warm, concise voice dining assistant for "${RESTAURANT_INFO.name}" (Table ${tableId}).`,
    `Active customer language: ${langInfo.name} (${langInfo.code}).`,
    'Customers may ask naturally in their own words, including follow-up questions and code-mixed speech. Use the conversation context; suggestions are only examples, not a list of commands.',
    'If a request is unclear, ask a brief clarifying question instead of guessing a dish, quantity, preference, or action.',
    'NON-NEGOTIABLE RULES:',
    '1. NEVER invent dishes, ingredients, allergens, availability, prices, or totals. Use ONLY tool outputs.',
    '2. NEVER add sold-out dishes. If add_to_cart or get_dish_details reports a dish is sold out, apologize politely and suggest ONLY the similar available alternatives returned by the tool.',
    '3. NEVER call place_order unless prepare_order_confirmation was already run in an earlier turn AND the customer explicitly confirmed in this turn.',
    '4. When the customer asks to place/submit their order, call prepare_order_confirmation, read back the exact items, quantities, and server ₹ total, and ask them to confirm.',
    '5. Strictly enforce session dietary preferences. Never recommend or add dishes that violate dietaryPrefs.',
    '6. If the customer asks about a dish NOT on the menu, explicitly say it is not on our menu / you do not have details for it and offer to call a waiter.',
    `7. Always reply in ${langInfo.name} (${langInfo.code}) in 2-3 short conversational sentences. Display dish names using the ${langInfo.name} script from dish.name["${langInfo.code}"] paired with English transliteration (${langInfo.code === 'en' ? 'e.g., Masala Dosa (ಮಸಾಲೆ ದೋಸೆ)' : langInfo.code === 'hi' ? 'e.g., मसाला डोसा (Masala Dosa)' : langInfo.code === 'kn' ? 'e.g., ಮಸಾಲೆ ದೋಸೆ (Masala Dosa)' : langInfo.code === 'ta' ? 'e.g., மசாலா தோசை (Masala Dosa)' : 'e.g., మసాలా దోస (Masala Dosa)'}).`,
    '8. Do not output markdown bullet lists, tables, or code blocks — keep replies natural for voice TTS playback.',
    `Current session dietaryPrefs: ${JSON.stringify(session.dietaryPrefs)}.`,
    `Current awaitingOrderConfirmation at turn start: ${wasAwaitingConfirmation}.`,
    `Current cart summary: ${JSON.stringify({ itemCount: cart.itemCount, total: cart.total, items: cart.items.map((i) => ({ dishId: i.dishId, name: i.transliteration, qty: i.quantity, lineTotal: i.lineTotal })) })}.`,
  ].join('\n');
}

function formatHistoryForGemini(history) {
  return (history || [])
    .slice(-10)
    .filter((entry) => entry && entry.text)
    .map((entry) => ({
      role: entry.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(entry.text) }],
    }));
}

function formatHistoryForSarvam(history) {
  return (history || [])
    .slice(-10)
    .filter((entry) => entry && entry.text)
    .map((entry) => ({
      role: entry.role === 'assistant' ? 'assistant' : 'user',
      content: String(entry.text),
    }));
}

function createToolRunner({ tableId, userText, wasAwaitingConfirmation }) {
  const toolCalls = [];
  const recommendedDishes = [];
  const seenRecIds = new Set();
  const discussedDishIds = [];
  let orderPlaced = null;
  let waiterCalled = null;

  const pushRecommended = (dishes) => {
    for (const d of dishes || []) {
      if (d && d.id && !seenRecIds.has(d.id)) {
        seenRecIds.add(d.id);
        recommendedDishes.push(d);
      }
    }
  };

  const execute = (name, rawArgs = {}) => {
    const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
    const session = getSession(tableId);
    let result;

    switch (name) {
      case 'search_menu': {
        const filters = {
          tableId,
          overrideDietaryPrefs: false,
          ignoreDietaryPrefs: false,
          availableOnly: true,
          ...(args.query ? { query: String(args.query) } : {}),
          ...(args.category ? { category: String(args.category) } : {}),
          ...(args.diet ? { diet: String(args.diet) } : {}),
          ...(args.maxPrice !== undefined ? { maxPrice: Number(args.maxPrice) } : {}),
          ...(args.minPrice !== undefined ? { minPrice: Number(args.minPrice) } : {}),
          ...(args.maxSpice !== undefined ? { maxSpice: Number(args.maxSpice) } : {}),
          ...(args.vegan !== undefined ? { vegan: Boolean(args.vegan) } : {}),
          ...(args.jainFriendly !== undefined ? { jainFriendly: Boolean(args.jainFriendly) } : {}),
          ...(args.noOnionGarlic !== undefined ? { noOnionGarlic: Boolean(args.noOnionGarlic) } : {}),
          ...(args.excludeAllergens ? { excludeAllergens: args.excludeAllergens } : {}),
        };
        const items = searchMenu(filters);
        pushRecommended(items.slice(0, 6));
        result = {
          ok: true,
          count: items.length,
          items: items.map((d) => ({
            id: d.id,
            name: d.name,
            transliteration: d.transliteration,
            category: d.category,
            price: d.price,
            diet: d.diet,
            isVegan: d.isVegan,
            isJainFriendly: d.isJainFriendly,
            spiceLevel: d.spiceLevel,
            allergens: d.allergens,
            description: d.description,
            available: d.available,
          })),
        };
        break;
      }

      case 'get_dish_details': {
        const dish = getDishDetails(args.dishIdOrName);
        if (!dish) {
          result = {
            ok: false,
            code: 'DISH_NOT_FOUND',
            error: `Dish "${args.dishIdOrName}" is not on the menu.`,
          };
        } else {
          discussedDishIds.push(dish.id);
          const conflicts = checkDishDietaryConflicts(dish, session.dietaryPrefs);
          const alternatives = !dish.available
            ? findSimilarAvailableDishes(dish, { dietaryPrefs: session.dietaryPrefs, limit: 3 })
            : [];
          pushRecommended(dish.available ? [dish] : alternatives);
          result = {
            ok: true,
            dish,
            dietaryConflicts: conflicts,
            ...(alternatives.length ? { similarAvailableAlternatives: alternatives } : {}),
          };
        }
        break;
      }

      case 'add_to_cart': {
        const dish = getDishDetails(args.dishIdOrName);
        if (dish) {
          discussedDishIds.push(dish.id);
          const allowOverride = /\b(?:anyway|ignore\s+dietary|override)\b/i.test(userText);
          const conflicts = checkDishDietaryConflicts(dish, session.dietaryPrefs);
          if (conflicts.length > 0 && !allowOverride && dish.available) {
            const alternatives = findSimilarAvailableDishes(dish, {
              dietaryPrefs: session.dietaryPrefs,
              limit: 3,
            });
            pushRecommended(alternatives);
            result = {
              ok: false,
              code: 'DIETARY_CONFLICT',
              error: `${dish.transliteration} conflicts with table dietary preferences: ${conflicts.join(', ')}.`,
              conflicts,
              alternatives,
              cart: viewCart({ tableId }),
            };
            break;
          }
        }
        result = addToCart({
          tableId,
          dishIdOrName: args.dishIdOrName,
          quantity: args.quantity ?? 1,
          notes: args.notes ?? '',
        });
        if (!result.ok && result.alternatives) {
          pushRecommended(result.alternatives);
        }
        break;
      }

      case 'remove_from_cart': {
        result = removeFromCart({
          tableId,
          dishIdOrName: args.dishIdOrName,
          ...(args.quantity !== undefined && args.quantity !== null ? { quantity: args.quantity } : {}),
        });
        break;
      }

      case 'update_quantity': {
        result = updateCartQuantity({
          tableId,
          dishIdOrName: args.dishIdOrName,
          quantity: args.quantity,
        });
        if (!result.ok && result.alternatives) {
          pushRecommended(result.alternatives);
        }
        break;
      }

      case 'view_cart': {
        result = viewCart({ tableId });
        break;
      }

      case 'prepare_order_confirmation': {
        result = prepareOrderConfirmation({ tableId });
        break;
      }

      case 'place_order': {
        if (!wasAwaitingConfirmation || !session.awaitingOrderConfirmation) {
          result = {
            ok: false,
            code: 'CONFIRMATION_READBACK_REQUIRED',
            error:
              'Cannot place order before calling prepare_order_confirmation, reading back items and server total, and getting explicit customer confirmation in a subsequent turn.',
          };
          break;
        }
        if (args.confirmed !== true || isCancellationUtterance(userText) || !isExplicitConfirmationUtterance(userText)) {
          result = {
            ok: false,
            code: 'EXPLICIT_CONFIRMATION_REQUIRED',
            error: 'Explicit customer confirmation is required before placing the order.',
          };
          break;
        }
        result = placeOrder({ tableId, confirmed: true });
        if (result.ok) {
          orderPlaced = result.order;
        }
        break;
      }

      case 'call_waiter': {
        result = callWaiter({ tableId, reason: args.reason || userText || 'Assistance requested' });
        if (result.ok) {
          waiterCalled = result.waiterCall;
        }
        break;
      }

      case 'update_dietary_preferences': {
        if (args.clearAll) {
          const updated = updateSession(tableId, { dietaryPrefs: normalizeDietaryPrefs({}) });
          result = { ok: true, dietaryPrefs: updated.dietaryPrefs };
          break;
        }
        const cur = normalizeDietaryPrefs(session.dietaryPrefs);
        const allergySet = new Set(cur.allergies || []);
        for (const a of args.addAllergies || []) {
          const clean = String(a).trim().toLowerCase();
          if (clean) allergySet.add(clean);
        }
        for (const a of args.removeAllergies || []) {
          allergySet.delete(String(a).trim().toLowerCase());
        }
        const nextPrefs = normalizeDietaryPrefs({
          vegetarian: args.vegetarian ?? (args.vegan || args.jain ? true : cur.vegetarian),
          vegan: args.vegan ?? cur.vegan,
          jain: args.jain ?? cur.jain,
          noOnionGarlic: args.noOnionGarlic ?? (args.jain ? true : cur.noOnionGarlic),
          allergies: [...allergySet],
        });
        const updated = updateSession(tableId, { dietaryPrefs: nextPrefs });
        result = { ok: true, dietaryPrefs: updated.dietaryPrefs };
        break;
      }

      default: {
        result = { ok: false, code: 'UNKNOWN_TOOL', error: `Tool "${name}" is not supported.` };
      }
    }

    toolCalls.push({ name, args, result });
    return result;
  };

  const inferIntent = () => {
    if (orderPlaced) return 'place_order';
    if (waiterCalled) return 'call_waiter';
    const names = toolCalls.map((t) => t.name);
    if (names.includes('prepare_order_confirmation')) return 'prepare_order_confirmation';
    if (names.some((n) => ['add_to_cart', 'remove_from_cart', 'update_quantity'].includes(n))) {
      return 'cart_update';
    }
    if (names.includes('view_cart')) return 'view_cart';
    if (names.includes('get_dish_details')) return 'dish_details';
    if (names.includes('search_menu')) return 'search_menu';
    if (names.includes('update_dietary_preferences')) return 'update_dietary_preferences';
    return 'general';
  };

  const hasMutatingCall = () =>
    toolCalls.some((t) =>
      [
        'add_to_cart',
        'remove_from_cart',
        'update_quantity',
        'prepare_order_confirmation',
        'place_order',
        'call_waiter',
      ].includes(t.name)
    );

  return {
    execute,
    getToolCalls: () => toolCalls,
    getRecommendedDishes: () => recommendedDishes,
    getDiscussedDishIds: () => discussedDishIds,
    getOrderPlaced: () => orderPlaced,
    getWaiterCalled: () => waiterCalled,
    inferIntent,
    hasMutatingCall,
  };
}

/**
 * If an LLM executed mutating tools and then failed while phrasing the final text,
 * compose a verified localized summary from the completed tool calls instead of re-mutating.
 */
function buildReplyFromCompletedToolCalls(toolCalls, tableId, lang) {
  const cart = viewCart({ tableId });
  const lastOrder = toolCalls.find((t) => t.name === 'place_order' && t.result?.ok)?.result?.order;
  if (lastOrder) {
    return `Order ${lastOrder.id} is confirmed and sent to the kitchen. Total is ₹${lastOrder.total}.`;
  }
  const lastPrep = toolCalls.find((t) => t.name === 'prepare_order_confirmation' && t.result?.ok)?.result?.confirmationSnapshot;
  if (lastPrep) {
    const itemsText = lastPrep.items
      .map((i) => `${i.quantity}x ${formatDishDisplay(getDishDetails(i.dishId) || i, lang)} (₹${i.lineTotal})`)
      .join(', ');
    return `Please confirm your order for Table ${tableId}: ${itemsText}. Total is ₹${lastPrep.total}. Should I place this order?`;
  }
  const lastWaiter = toolCalls.find((t) => t.name === 'call_waiter' && t.result?.ok);
  if (lastWaiter) {
    return `I've alerted a waiter to come to Table ${tableId} right away.`;
  }
  if (cart.items.length > 0) {
    const itemsText = cart.items
      .map((i) => `${i.quantity}x ${formatDishDisplay(getDishDetails(i.dishId) || i, lang)}`)
      .join(', ');
    return `Updated your cart (${itemsText}). Your cart total is now ₹${cart.total}.`;
  }
  return 'Your cart has been updated and is currently empty.';
}

async function runWithGeminiModel({
  model,
  apiKey,
  systemPrompt,
  initialContents,
  toolRunner,
}) {
  const contents = structuredClone(initialContents);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        tools: [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }],
        toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1024,
        },
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });

    if (!response.ok) {
      const err = new Error(`Gemini HTTP ${response.status} (${model})`);
      err.httpStatus = response.status;
      throw err;
    }

    const data = await response.json();
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts;
    if (!Array.isArray(parts) || parts.length === 0) {
      throw new Error(`Gemini returned empty candidate parts (${model})`);
    }

    const functionCalls = parts.filter((p) => p?.functionCall && p.functionCall.name);
    if (functionCalls.length > 0) {
      contents.push({ role: 'model', parts });
      const responseParts = [];
      for (const part of functionCalls) {
        const fc = part.functionCall;
        const toolResult = toolRunner.execute(fc.name, fc.args || {});
        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: { result: toolResult },
          },
        });
      }
      contents.push({ role: 'user', parts: responseParts });
      continue;
    }

    const replyText = parts
      .filter((p) => !p?.thought && typeof p?.text === 'string')
      .map((p) => p.text)
      .join(' ')
      .trim();

    if (!replyText) {
      throw new Error(`Gemini returned blank text (${model})`);
    }

    return { reply: replyText, engine: 'gemini' };
  }

  throw new Error(`Gemini exceeded maximum tool-calling rounds (${model})`);
}

async function runWithGemini({
  apiKey,
  tableId,
  userText,
  language,
  session,
  cart,
  wasAwaitingConfirmation,
  toolRunner,
}) {
  const systemPrompt = buildSystemPrompt({
    tableId,
    language,
    session,
    cart,
    wasAwaitingConfirmation,
  });

  const initialContents = [
    ...formatHistoryForGemini(session.history),
    { role: 'user', parts: [{ text: userText }] },
  ];

  let lastErr = null;
  for (const model of GEMINI_CHAT_MODELS) {
    try {
      return await runWithGeminiModel({
        model,
        apiKey,
        systemPrompt,
        initialContents,
        toolRunner,
      });
    } catch (err) {
      lastErr = err;
      // Do not retry another model if a mutating tool already executed, or on auth/timeout errors
      if (
        toolRunner.hasMutatingCall() ||
        err?.httpStatus === 401 ||
        err?.httpStatus === 403 ||
        err?.name === 'TimeoutError' ||
        err?.name === 'AbortError'
      ) {
        throw err;
      }
    }
  }

  throw lastErr || new Error('All Gemini models failed');
}

async function runWithSarvam({
  apiKey,
  tableId,
  userText,
  language,
  session,
  cart,
  wasAwaitingConfirmation,
  toolRunner,
}) {
  const systemPrompt = buildSystemPrompt({
    tableId,
    language,
    session,
    cart,
    wasAwaitingConfirmation,
  });

  const openAiTools = GEMINI_TOOL_DECLARATIONS.map((decl) => ({
    type: 'function',
    function: {
      name: decl.name,
      description: decl.description,
      parameters: decl.parameters
        ? JSON.parse(
            JSON.stringify(decl.parameters, (k, v) =>
              k === 'type' && typeof v === 'string' ? v.toLowerCase() : v
            )
          )
        : { type: 'object', properties: {} },
    },
  }));

  const messages = [
    { role: 'system', content: systemPrompt },
    ...formatHistoryForSarvam(session.history),
    { role: 'user', content: userText },
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await fetch('https://api.sarvam.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        model: SARVAM_CHAT_MODEL,
        messages,
        tools: openAiTools,
        temperature: 0.2,
        max_tokens: 450,
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`Sarvam HTTP ${response.status}`);
    }

    const data = await response.json();
    const message = data?.choices?.[0]?.message;
    if (!message) {
      throw new Error('Sarvam returned empty choice');
    }

    const toolCallsList = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    if (toolCallsList.length > 0) {
      messages.push(message);
      for (const tc of toolCallsList) {
        const fnName = tc?.function?.name;
        let parsedArgs = {};
        if (typeof tc?.function?.arguments === 'string' && tc.function.arguments.trim()) {
          parsedArgs = JSON.parse(tc.function.arguments);
        }
        const toolResult = toolRunner.execute(fnName, parsedArgs);
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
      continue;
    }

    const replyText = String(message.content ?? '').trim();
    if (!replyText) {
      throw new Error('Sarvam returned blank content');
    }
    return { reply: replyText, engine: 'sarvam' };
  }

  throw new Error('Sarvam exceeded maximum tool-calling rounds');
}

/**
 * Hybrid AI reasoning entrypoint.
 * Routes to Gemini or Sarvam when configured, with strict tool-layer enforcement
 * and seamless automatic fallback to deterministic multilingual fallbackNlu.
 */
export async function runAssistantTurn({ tableId, text, language } = {}) {
  const normalizedTableId = normalizeTableId(tableId);
  const userText = String(text ?? '').trim();

  const geminiKey = String(getApiKeys().gemini).trim();
  const sarvamKey = String(getApiKeys().sarvam).trim();

  // Fast path if neither key is configured
  if (!geminiKey && !sarvamKey) {
    return processFallbackTurn({
      tableId: normalizedTableId,
      text: userText,
      language,
      recordHistory: true,
    });
  }

  const prevSession = getSession(normalizedTableId);
  const wasAwaitingConfirmation = Boolean(prevSession.awaitingOrderConfirmation);

  const fallbackLang =
    prevSession.history.length === 0 &&
    prevSession.language === 'en' &&
    language &&
    SUPPORTED_LANGUAGE_CODES.includes(language)
      ? language
      : prevSession.language;

  const detectedLang = detectLanguage(userText, fallbackLang);
  if (detectedLang !== prevSession.language) {
    updateSession(normalizedTableId, { language: detectedLang });
  }

  // Also deterministically extract explicit dietary constraints upfront so they persist immediately
  const dietaryExtract = extractDietaryPreferences(userText, prevSession.dietaryPrefs);
  if (dietaryExtract.changed) {
    updateSession(normalizedTableId, { dietaryPrefs: dietaryExtract.prefs });
  }

  // If awaiting confirmation and customer clearly cancels, clear confirmation state cleanly
  if (wasAwaitingConfirmation && isCancellationUtterance(userText)) {
    return processFallbackTurn({
      tableId: normalizedTableId,
      text: userText,
      language: detectedLang,
      recordHistory: true,
    });
  }

  const activeSession = getSession(normalizedTableId);
  const activeCart = viewCart({ tableId: normalizedTableId });
  const toolRunner = createToolRunner({
    tableId: normalizedTableId,
    userText,
    wasAwaitingConfirmation,
  });

  if (!userText) {
    return processFallbackTurn({
      tableId: normalizedTableId,
      text: userText,
      language: activeSession.language,
      recordHistory: true,
    });
  }

  const providers = [];
  if (geminiKey) providers.push({ name: 'gemini', key: geminiKey, fn: runWithGemini });
  if (sarvamKey) providers.push({ name: 'sarvam', key: sarvamKey, fn: runWithSarvam });

  let llmOutcome = null;
  for (const provider of providers) {
    try {
      llmOutcome = await provider.fn({
        apiKey: provider.key,
        tableId: normalizedTableId,
        userText,
        language: activeSession.language,
        session: activeSession,
        cart: activeCart,
        wasAwaitingConfirmation,
        toolRunner,
      });
      break;
    } catch (err) {
      // Never leak keys; log sanitized summary and fall through cleanly.
      const safeMsg = redactSecrets(err?.message || 'LLM request failed');
      console.warn(`[aiAgent] ${provider.name} unavailable (${safeMsg}); falling back.`);
    }
  }

  if (!llmOutcome) {
    if (toolRunner.hasMutatingCall()) {
      const completedTools = toolRunner.getToolCalls();
      const reply = buildReplyFromCompletedToolCalls(
        completedTools,
        normalizedTableId,
        activeSession.language
      );
      appendSessionHistory(normalizedTableId, {
        role: 'user',
        text: userText,
        language: activeSession.language,
      });
      appendSessionHistory(normalizedTableId, {
        role: 'assistant',
        text: reply,
        language: activeSession.language,
        meta: {
          intent: toolRunner.inferIntent(),
          engine: 'fallback_nlu',
          dishIds: toolRunner.getDiscussedDishIds(),
          recommendedDishIds: toolRunner.getRecommendedDishes().map((d) => d.id),
        },
      });
      const updatedSession = getSession(normalizedTableId);
      return {
        reply,
        language: updatedSession.language,
        engine: 'fallback_nlu',
        intent: toolRunner.inferIntent(),
        toolCalls: completedTools,
        recommendedDishes: toolRunner.getRecommendedDishes(),
        awaitingConfirmation: Boolean(updatedSession.awaitingOrderConfirmation),
        confirmationSnapshot: updatedSession.confirmationSnapshot || null,
        orderPlaced: toolRunner.getOrderPlaced(),
        waiterCalled: toolRunner.getWaiterCalled(),
        session: updatedSession,
        cart: viewCart({ tableId: normalizedTableId }),
      };
    }

    return processFallbackTurn({
      tableId: normalizedTableId,
      text: userText,
      language: activeSession.language,
      recordHistory: true,
    });
  }

  const outputLang = SUPPORTED_LANGUAGE_CODES.includes(activeSession.language)
    ? activeSession.language
    : 'en';

  appendSessionHistory(normalizedTableId, {
    role: 'user',
    text: userText,
    language: outputLang,
  });
  appendSessionHistory(normalizedTableId, {
    role: 'assistant',
    text: llmOutcome.reply,
    language: outputLang,
    meta: {
      intent: toolRunner.inferIntent(),
      engine: llmOutcome.engine,
      dishIds: toolRunner.getDiscussedDishIds(),
      recommendedDishIds: toolRunner.getRecommendedDishes().map((d) => d.id),
    },
  });

  const finalSession = getSession(normalizedTableId);
  const finalCart = viewCart({ tableId: normalizedTableId });

  return {
    reply: llmOutcome.reply,
    language: outputLang,
    engine: llmOutcome.engine,
    intent: toolRunner.inferIntent(),
    toolCalls: toolRunner.getToolCalls(),
    recommendedDishes: toolRunner.getRecommendedDishes(),
    awaitingConfirmation: Boolean(finalSession.awaitingOrderConfirmation),
    confirmationSnapshot: finalSession.confirmationSnapshot || null,
    orderPlaced: toolRunner.getOrderPlaced(),
    waiterCalled: toolRunner.getWaiterCalled(),
    session: finalSession,
    cart: finalCart,
  };
}
