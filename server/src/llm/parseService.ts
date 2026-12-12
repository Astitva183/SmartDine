import {
  ParseResponseSchema,
  isProtectedModifier,
  type MenuItem,
  type OrderLineInput,
  type ParseApiResponse,
  type ParseOperation,
  type ParseResponse,
  type UnavailableItemReport,
  type UnsupportedModifierReport,
} from '@smartdine/shared';
import type { ServerEnv } from '../env.js';
import { runServerDemoParse } from './demoParser.js';
import { GeminiApiError, callGeminiJson } from './geminiParser.js';
import { SYSTEM_PROMPT, buildParseUserPrompt } from './promptBuilder.js';

function getAlternatives(item: MenuItem, menu: MenuItem[]): string[] {
  return menu
    .filter((m) => m.category === item.category && m.available && m.id !== item.id)
    .slice(0, 3)
    .map((m) => m.name);
}

function didWaiterRequestAlternatives(transcript: string): boolean {
  return /\b(instead|alternative|alternates|substitute|what else|suggest|other option|options|recommend|kya hai|badle|bere enu)\b/i.test(
    transcript
  );
}

/**
 * Enforces hard menu invariants on the backend so Gemini can never invent dishes,
 * add unavailable items, silently assume invalid quantities, or confirm unsupported modifiers.
 */
export function validateAndSanitizeParseResponse(
  raw: ParseResponse,
  menu: MenuItem[],
  currentOrder: OrderLineInput[],
  transcript = ''
): ParseResponse {
  const menuById = new Map<string, MenuItem>();
  const menuByLowerName = new Map<string, MenuItem>();
  for (const item of menu) {
    menuById.set(item.id, item);
    menuByLowerName.set(item.name.toLowerCase(), item);
  }

  const activeOrder = currentOrder.filter((line) => line.item_status !== 'removed');
  const lineTargetIds = new Set<string>();
  for (const line of activeOrder) {
    lineTargetIds.add(line.line_id);
    lineTargetIds.add(line.menu_item_id);
  }

  const operations: ParseOperation[] = [];
  const unavailableMap = new Map<string, UnavailableItemReport>();
  const unknownSet = new Set<string>(raw.unknown);
  const unsupportedModifiers: UnsupportedModifierReport[] = [...(raw.unsupported_modifiers ?? [])];
  const alternativesRequested = didWaiterRequestAlternatives(transcript);

  for (const entry of raw.unavailable) {
    const matched = menuByLowerName.get(entry.requested.toLowerCase());
    const alternatives = matched
      ? getAlternatives(matched, menu)
      : entry.alternatives
          .filter((alt) => menuByLowerName.get(alt.toLowerCase())?.available)
          .slice(0, 3);
    unavailableMap.set(entry.requested.toLowerCase(), {
      requested: matched?.name ?? entry.requested,
      alternatives,
      alternatives_requested: Boolean(entry.alternatives_requested || alternativesRequested),
    });
  }

  for (const op of raw.operations) {
    if (op.op === 'add_item') {
      const item = menuById.get(op.menu_item_id);
      if (!item) {
        unknownSet.add(op.menu_item_id.replace(/_/g, ' ').trim());
        continue;
      }

      if (!item.available) {
        unavailableMap.set(item.name.toLowerCase(), {
          requested: item.name,
          alternatives: getAlternatives(item, menu),
          alternatives_requested: alternativesRequested,
        });
        continue;
      }

      if (!Number.isInteger(op.quantity) || op.quantity <= 0) {
        operations.push({
          op: 'ask_question',
          question: `How many ${item.name}?`,
          options: ['1', '2', '3', '4'],
          ambiguity_type: 'quantity',
        });
        continue;
      }

      const validLower = new Set(item.valid_modifiers.map((m) => m.toLowerCase()));
      const validModifiers: string[] = [];

      for (const mod of op.modifiers) {
        const cleanMod = mod.trim();
        if (!cleanMod) continue;
        if (validLower.has(cleanMod.toLowerCase()) || isProtectedModifier(cleanMod)) {
          const canonical =
            item.valid_modifiers.find((m) => m.toLowerCase() === cleanMod.toLowerCase()) ??
            cleanMod.toLowerCase();
          if (!validModifiers.includes(canonical)) {
            validModifiers.push(canonical);
          }
        } else {
          // Record unsupported modifier separately so waiter sees it is NOT confirmed by menu
          unsupportedModifiers.push({
            menu_item_id: item.id,
            item_name: item.name,
            modifier: cleanMod,
            valid_options: item.valid_modifiers.slice(0, 4),
            quantity: op.quantity,
          });
        }
      }

      operations.push({
        op: 'add_item',
        menu_item_id: item.id,
        quantity: op.quantity,
        modifiers: validModifiers,
      });
    } else if (
      op.op === 'update_quantity' ||
      op.op === 'remove_item' ||
      op.op === 'add_modifier' ||
      op.op === 'remove_modifier'
    ) {
      if (!lineTargetIds.has(op.target)) {
        continue;
      }
      if (op.op === 'add_modifier') {
        const targetLine = activeOrder.find(
          (l) => l.line_id === op.target || l.menu_item_id === op.target
        );
        const item = targetLine ? menuById.get(targetLine.menu_item_id) : undefined;
        const cleanMod = op.modifier.trim();
        const canonicalValid = item?.valid_modifiers.find(
          (m) => m.toLowerCase() === cleanMod.toLowerCase()
        );
        if (item && !canonicalValid && !isProtectedModifier(cleanMod)) {
          unsupportedModifiers.push({
            menu_item_id: item.id,
            item_name: item.name,
            modifier: cleanMod,
            valid_options: item.valid_modifiers.slice(0, 4),
            ...(targetLine ? { quantity: targetLine.quantity } : {}),
          });
          continue;
        }
        operations.push({
          ...op,
          modifier: canonicalValid ?? cleanMod.toLowerCase(),
        });
        continue;
      }
      operations.push(op);
    } else if (op.op === 'ask_question') {
      operations.push(op);
    }
  }

  return {
    operations,
    unavailable: Array.from(unavailableMap.values()),
    unknown: Array.from(unknownSet),
    ...(unsupportedModifiers.length > 0 ? { unsupported_modifiers: unsupportedModifiers } : {}),
  };
}

export async function parseOrderTranscript(
  env: ServerEnv,
  params: {
    transcript: string;
    tableNumber: number;
    currentOrder: OrderLineInput[];
    menu: MenuItem[];
    useDemo?: boolean;
  }
): Promise<ParseApiResponse> {
  const startedAt = performance.now();
  const shouldUseDemo = Boolean(params.useDemo) || env.demoMode;

  if (shouldUseDemo) {
    const rawDemo = runServerDemoParse(params.transcript, params.menu, params.currentOrder);
    const validatedDemo = validateAndSanitizeParseResponse(
      rawDemo,
      params.menu,
      params.currentOrder,
      params.transcript
    );
    return {
      ...validatedDemo,
      processed_ms: Math.max(1, Math.round(performance.now() - startedAt)),
      provider: 'demo',
      model: 'demo-parser',
    };
  }

  let lastValidationError = '';

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const userPrompt = buildParseUserPrompt({
      menu: params.menu,
      tableNumber: params.tableNumber,
      currentOrder: params.currentOrder,
      transcript: params.transcript,
      retryFeedback: attempt === 2 ? lastValidationError : undefined,
    });

    try {
      const candidateJson = await callGeminiJson(env, SYSTEM_PROMPT, userPrompt);
      const parsed = ParseResponseSchema.safeParse(candidateJson);

      if (!parsed.success) {
        lastValidationError = parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
          .join('; ');
        if (attempt === 1) continue;
        throw new GeminiApiError(
          502,
          'Gemini returned an order structure that failed validation.',
          'INVALID_JSON'
        );
      }

      const sanitized = validateAndSanitizeParseResponse(
        parsed.data,
        params.menu,
        params.currentOrder,
        params.transcript
      );

      return {
        ...sanitized,
        processed_ms: Math.max(1, Math.round(performance.now() - startedAt)),
        provider: 'gemini',
        model: env.llmModel || 'gemini-3.5-flash-lite',
      };
    } catch (err) {
      if (err instanceof GeminiApiError && err.code === 'INVALID_JSON' && attempt === 1) {
        lastValidationError = err.message;
        continue;
      }
      if (err instanceof GeminiApiError && err.transient && attempt === 1) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      throw err;
    }
  }

  throw new GeminiApiError(502, 'Order parsing failed after retry.', 'INVALID_JSON');
}
