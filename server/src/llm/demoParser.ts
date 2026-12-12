import type { MenuItem, OrderLineInput, ParseResponse } from '@smartdine/shared';

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  ek: 1,
  ondu: 1,
  two: 2,
  do: 2,
  eradu: 2,
  three: 3,
  teen: 3,
  mooru: 3,
  four: 4,
  char: 4,
  naalku: 4,
  five: 5,
  paanch: 5,
  aidu: 5,
};

const MODIFIER_SYNONYMS: Array<[RegExp, string]> = [
  [/\b(no onion|without onion|bina pyaz|erulli beda|no pyaz)\b/i, 'no onion'],
  [/\b(no garlic|without garlic|bina lehsun|lehsun nahi|bellulli beda)\b/i, 'no garlic'],
  [/\b(bina pyaz lehsun|no onion garlic)\b/i, 'no onion'],
  [/\b(bina pyaz lehsun|no onion garlic)\b/i, 'no garlic'],
  [/\b(jain)\b/i, 'jain'],
  [/\b(no nuts|without nuts|no cashew|without cashew|no almond)\b/i, 'no nuts'],
  [/\b(no dairy|without dairy|vegan|no ghee|no milk|no butter)\b/i, 'no dairy'],
  [/\b(no egg|without egg)\b/i, 'no egg'],
  [/\b(less oil|low oil)\b/i, 'less oil'],
  [/\b(cold|chilled)\b/i, 'cold'],
  [/\b(warm|hot)\b/i, 'warm'],
  [/\b(no spice|no spice at all|zero spice|khara beda)\b/i, 'no spice'],
  [/\b(less spicy|spicy kam|kam spicy|mild|less spice|swalpa khara kam)\b/i, 'less spicy'],
  [/\b(extra crispy|crispy)\b/i, 'extra crispy'],
  [/\b(no sugar|without sugar|bina cheeni|sugarless|sakkare beda)\b/i, 'no sugar'],
  [/\b(less sugar|sugar kam|kam cheeni|low sugar)\b/i, 'less sugar'],
  [/\b(sambar dip|dip)\b/i, 'sambar dip'],
  [/\b(extra chutney)\b/i, 'extra chutney'],
  [/\b(without chutney|no chutney)\b/i, 'without chutney'],
  [/\b(extra cheese|no cheese|with cheese)\b/i, 'extra cheese'],
  [/\b(extra ghee)\b/i, 'extra ghee'],
  [/\b(strong)\b/i, 'strong'],
];

const VAGUE_QUANTITY_REGEX =
  /\b(some|few|couple|several|two or three|ek do|do teen|one or two|2-3|1-2|thoda|swalpa)\b/i;

function extractModifiers(clause: string): string[] {
  const found = new Set<string>();
  for (const [pattern, canonical] of MODIFIER_SYNONYMS) {
    if (pattern.test(clause)) found.add(canonical);
  }
  return Array.from(found);
}

function hasExplicitQuantity(clause: string): boolean {
  if (VAGUE_QUANTITY_REGEX.test(clause)) return false;
  if (/\b\d+\b/.test(clause)) return true;
  return Object.keys(NUMBER_WORDS).some((word) => new RegExp(`\\b${word}\\b`, 'i').test(clause));
}

function extractQuantity(clause: string): number {
  const digitMatch = clause.match(/\b(\d+)\b/);
  if (digitMatch) return Math.max(1, Number(digitMatch[1]));
  for (const [word, qty] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(clause)) return qty;
  }
  return 1;
}

function findMenuMatch(clause: string, menu: MenuItem[]): MenuItem | null {
  const normalized = clause.toLowerCase();
  let best: { item: MenuItem; len: number } | null = null;

  for (const item of menu) {
    const candidates = [item.name.toLowerCase(), ...item.aliases.map((a) => a.toLowerCase())];
    for (const alias of candidates) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(normalized) && (!best || alias.length > best.len)) {
        best = { item, len: alias.length };
      }
    }
  }
  return best?.item ?? null;
}

/**
 * Deterministic backend Demo Mode parser used when DEMO_MODE=true.
 */
export function runServerDemoParse(
  rawTranscript: string,
  menu: MenuItem[],
  currentOrder: OrderLineInput[]
): ParseResponse {
  const text = rawTranscript.trim();
  const operations: ParseResponse['operations'] = [];
  const unavailable: ParseResponse['unavailable'] = [];
  const unknown: string[] = [];

  if (!text) return { operations, unavailable, unknown };

  const alternativesRequested =
    /\b(instead|alternative|alternates|substitute|what else|suggest|other option|kya hai|badle)\b/i.test(
      text
    );

  // Apply clarification tags if present, e.g. [Clarification: Which dosa? -> Masala Dosa]
  let workingText = text;
  const clarMatch = text.match(/\[Clarification:\s*([^\]]+)\]/i);
  if (clarMatch) {
    workingText = text.replace(clarMatch[0], '').trim();
    const pairs = clarMatch[1].split(';').map((s) => s.trim());
    for (const pair of pairs) {
      const [qPart, aPart] = pair.split('->').map((s) => s?.trim() ?? '');
      if (!qPart || !aPart) continue;
      if (/which dosa/i.test(qPart)) {
        workingText = workingText.replace(/\b(dosas?|dose)\b/i, aPart);
      } else if (/how many/i.test(qPart)) {
        const dishMatch = qPart.match(/how many\s+([^?]+)/i)?.[1]?.trim();
        if (dishMatch) {
          workingText = workingText.replace(
            new RegExp(
              `\\b(?:some|few|couple|two or three|ek do|do teen|one or two)?\\s*(${dishMatch.replace(
                /[.*+?^${}()|[\]\\]/g,
                '\\$&'
              )})`,
              'i'
            ),
            `${aPart} $1`
          );
        }
      }
    }
  }

  const withoutTable = workingText.replace(
    /\btable\s+(\d+|one|two|three|four|five|six|seven|eight)\b[,\s]*/i,
    ''
  );

  if (/\bno spice at all\b/i.test(withoutTable)) {
    const matched = findMenuMatch(withoutTable, menu);
    const targetLine = matched
      ? currentOrder.find((l) => l.menu_item_id === matched.id && l.item_status !== 'removed')
      : currentOrder.find((l) => l.modifiers.includes('less spicy'));
    if (targetLine) {
      if (targetLine.modifiers.includes('less spicy')) {
        operations.push({ op: 'remove_modifier', target: targetLine.line_id, modifier: 'less spicy' });
      }
      operations.push({ op: 'add_modifier', target: targetLine.line_id, modifier: 'no spice' });
      return { operations, unavailable, unknown };
    }
  }

  const clauses = withoutTable
    .split(/\s*(?:,|\band\b|\baur\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const resolvedClauses: string[] = [];
  for (const clause of clauses) {
    if (/^(no wait|wait|alla alla|sorry|actually)\b/i.test(clause)) {
      const cleaned = clause.replace(/^(no wait|wait|alla alla|sorry|actually)\s*/i, '').trim();
      if (!cleaned) {
        resolvedClauses.pop();
        continue;
      }
      if (resolvedClauses.length > 0) {
        const prevMatch = findMenuMatch(resolvedClauses[resolvedClauses.length - 1], menu);
        const currMatch = findMenuMatch(cleaned, menu);
        if (!prevMatch || !currMatch || prevMatch.id === currMatch.id) {
          resolvedClauses[resolvedClauses.length - 1] = cleaned;
          continue;
        }
      }
      resolvedClauses.push(cleaned);
      continue;
    }
    resolvedClauses.push(clause);
  }

  for (const clause of resolvedClauses) {
    if (!clause || /^(uh|um|madri|dena|beku)$/i.test(clause)) continue;

    if (/^\b(remove|cancel|delete)\b/i.test(clause)) {
      const matched = findMenuMatch(clause, menu);
      if (matched) {
        const line = currentOrder.find(
          (l) => l.menu_item_id === matched.id && l.item_status !== 'removed'
        );
        if (line) {
          operations.push({ op: 'remove_item', target: line.line_id });
          continue;
        }
      }
    }

    if (/^(change|make|update|set)\b/i.test(clause) && hasExplicitQuantity(clause)) {
      const matched = findMenuMatch(clause, menu);
      if (matched) {
        const line = currentOrder.find(
          (l) => l.menu_item_id === matched.id && l.item_status !== 'removed'
        );
        if (line) {
          operations.push({
            op: 'update_quantity',
            target: line.line_id,
            quantity: extractQuantity(clause),
          });
          continue;
        }
      }
    }

    // Handle explicit "A or B" dish choice ambiguity
    if (/\bor\b/i.test(clause) && !/\b(?:two|three|four|one|\d+)\s+or\s+\d+\b/i.test(clause)) {
      const sideMatches = clause
        .split(/\s+or\s+/i)
        .map((part) => findMenuMatch(part, menu))
        .filter((m): m is MenuItem => Boolean(m));
      if (sideMatches.length >= 2) {
        const options = Array.from(new Set(sideMatches.map((m) => m.name))).slice(0, 4);
        if (options.length >= 2) {
          operations.push({
            op: 'ask_question',
            question: `Which would you like: ${options.join(' or ')}?`,
            options,
            ambiguity_type: 'item',
          });
          return { operations, unavailable, unknown };
        }
      }
    }

    const matched = findMenuMatch(clause, menu);
    const mods = extractModifiers(clause);
    if (!matched && mods.length > 0 && operations.length > 0) {
      // Find the preceding add_item with plain/remaining quantity > 0
      const plainIdx = operations.findIndex(
        (op) => op.op === 'add_item' && op.modifiers.length === 0 && op.quantity >= 1
      );
      const prevOp =
        plainIdx !== -1 ? operations[plainIdx] : operations[operations.length - 1];
      if (prevOp.op === 'add_item') {
        if (hasExplicitQuantity(clause) && prevOp.quantity > 1) {
          const splitQty = Math.min(extractQuantity(clause), prevOp.quantity - 1) || 1;
          prevOp.quantity -= splitQty;
          operations.push({
            op: 'add_item',
            menu_item_id: prevOp.menu_item_id,
            quantity: splitQty,
            modifiers: mods,
          });
        } else if (
          hasExplicitQuantity(clause) &&
          prevOp.quantity === 1 &&
          prevOp.modifiers.length === 0 &&
          extractQuantity(clause) === 1
        ) {
          // Last remaining plain unit in a multi-split phrase gets this modifier directly
          prevOp.modifiers.push(...mods);
        } else {
          for (const mod of mods) {
            if (!prevOp.modifiers.includes(mod)) prevOp.modifiers.push(mod);
          }
        }
        continue;
      }
    }

    if (!matched && /\b(dosa|dose)\b/i.test(clause)) {
      operations.push({
        op: 'ask_question',
        question: 'Which dosa: Masala, Plain, Set, or Rava?',
        options: ['Masala Dosa', 'Plain Dosa', 'Set Dosa', 'Rava Dosa'],
        ambiguity_type: 'item',
      });
      return { operations, unavailable, unknown };
    }

    if (!matched) {
      const unknownMatch = clause.match(
        /\b(pizza|burger|pasta|sandwich|noodles|momos|biryani|fried rice|coke|pepsi)\b/i
      );
      if (unknownMatch) {
        unknown.push(unknownMatch[1].toLowerCase());
      } else if (clause.length > 2 && !/^(uh|um|ok|okay|please|anna|bhaiya)$/i.test(clause)) {
        unknown.push(clause);
      }
      continue;
    }

    if (!matched.available) {
      const alternatives = menu
        .filter((m) => m.category === matched.category && m.available && m.id !== matched.id)
        .slice(0, 3)
        .map((m) => m.name);
      unavailable.push({
        requested: matched.name,
        alternatives,
        alternatives_requested: alternativesRequested,
      });
      continue;
    }

    if (!hasExplicitQuantity(clause)) {
      operations.push({
        op: 'ask_question',
        question: `How many ${matched.name}?`,
        options: ['1', '2', '3', '4'],
        ambiguity_type: 'quantity',
      });
      return { operations, unavailable, unknown };
    }

    operations.push({
      op: 'add_item',
      menu_item_id: matched.id,
      quantity: extractQuantity(clause),
      modifiers: mods,
    });
  }

  return { operations, unavailable, unknown };
}
