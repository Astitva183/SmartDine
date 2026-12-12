import seedMenuJson from '../../../data/seed_menu.json';
import { SMARTDINE_CONFIG, type MenuItem, type ParseResponse } from '@smartdine/shared';
import type { TableOrderState, WaiterOrderLine } from '../types/waiter';

export const CANONICAL_MENU: MenuItem[] = seedMenuJson as MenuItem[];

export const DEMO_UTTERANCE_PRESETS = [
  {
    label: 'Split modifier + unavailable coffee',
    transcript: 'Table six, two masala dosa, one no onion, uh, one filter coffee less sugar',
  },
  {
    label: 'Code-mixed self-correction (HI/KN/EN)',
    transcript: 'Ek plain dosa, no wait, two plain dosa, ondu bisibele bath, spicy kam',
  },
  {
    label: 'Ambiguous "two dosa"',
    transcript: 'Two dosa, one no onion',
  },
  {
    label: 'Protected Jain + unknown pizza',
    transcript: 'Ondu BBB jain madri, bina pyaz lehsun, aur ek pizza dena',
  },
  {
    label: 'Edit sent order (remove + add)',
    transcript: 'Remove the plain dosa and add one idli',
  },
] as const;

export function createEmptyTableState(tableNumber: number): TableOrderState {
  return {
    tableNumber,
    ticketStatus: 'draft',
    revision: 1,
    hasUnsentEdits: false,
    rawTranscript: '',
    processedSeconds: null,
    lines: [],
    question: null,
    unavailableItems: [],
    unknownItems: [],
    unsupportedModifiers: [],
  };
}

export function createInitialTables(): Record<number, TableOrderState> {
  const tables: Record<number, TableOrderState> = {};

  for (const num of SMARTDINE_CONFIG.tableNumbers) {
    tables[num] = createEmptyTableState(num);
  }

  // Table 1: Active draft showing red modifier chips (including protected "no onion")
  tables[1] = {
    tableNumber: 1,
    ticketStatus: 'draft',
    revision: 1,
    hasUnsentEdits: false,
    rawTranscript: 'Table one, two masala dosa, one no onion, and one idli vada sambar dip',
    processedSeconds: 0.4,
    lines: [
      {
        lineId: 't1-line-1',
        menuItemId: 'masala_dosa',
        quantity: 1,
        modifiers: [],
        itemStatus: 'new',
        changeMarker: 'none',
      },
      {
        lineId: 't1-line-2',
        menuItemId: 'masala_dosa',
        quantity: 1,
        modifiers: ['no onion'],
        itemStatus: 'new',
        changeMarker: 'none',
      },
      {
        lineId: 't1-line-3',
        menuItemId: 'idli_vada',
        quantity: 1,
        modifiers: ['sambar dip'],
        itemStatus: 'new',
        changeMarker: 'none',
      },
    ],
    question: null,
    unavailableItems: [],
    unknownItems: [],
  };

  // Table 4: Ready ticket from kitchen
  tables[4] = {
    tableNumber: 4,
    ticketStatus: 'ready',
    revision: 1,
    hasUnsentEdits: false,
    rawTranscript: 'Two tea less sugar, one kesari bath no nuts',
    processedSeconds: 0.3,
    lines: [
      {
        lineId: 't4-line-1',
        menuItemId: 'tea',
        quantity: 2,
        modifiers: ['less sugar'],
        itemStatus: 'ready',
        changeMarker: 'none',
      },
      {
        lineId: 't4-line-2',
        menuItemId: 'kesari_bath',
        quantity: 1,
        modifiers: ['no nuts'],
        itemStatus: 'ready',
        changeMarker: 'none',
      },
    ],
    question: null,
    unavailableItems: [],
    unknownItems: [],
  };

  // Table 6: Sent ticket with kitchen responses (including one "preparing" item to test "already started")
  tables[6] = {
    tableNumber: 6,
    ticketStatus: 'in_progress',
    revision: 2,
    hasUnsentEdits: false,
    rawTranscript: 'Ek plain dosa, ondu bisibele bath spicy kam, one medu vada no onion',
    processedSeconds: 0.5,
    lines: [
      {
        lineId: 't6-line-1',
        menuItemId: 'plain_dosa',
        quantity: 1,
        modifiers: ['extra crispy'],
        itemStatus: 'acknowledged',
        changeMarker: 'none',
      },
      {
        lineId: 't6-line-2',
        menuItemId: 'bisi_bele_bath',
        quantity: 1,
        modifiers: ['less spicy'],
        itemStatus: 'preparing',
        changeMarker: 'changed',
        changeNote: 'Spice reduced',
      },
      {
        lineId: 't6-line-3',
        menuItemId: 'medu_vada',
        quantity: 2,
        modifiers: ['no onion'],
        itemStatus: 'new',
        changeMarker: 'new',
      },
    ],
    question: null,
    unavailableItems: [],
    unknownItems: [],
  };

  return tables;
}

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
  [/\b(no spice|no spice at all|zero spice|khara beda)\b/i, 'no spice'],
  [/\b(less spicy|spicy kam|kam spicy|mild|less spice|swalpa khara kam)\b/i, 'less spicy'],
  [/\b(extra crispy|crispy)\b/i, 'extra crispy'],
  [/\b(no sugar|without sugar|bina cheeni|sugarless|sakkare beda)\b/i, 'no sugar'],
  [/\b(less sugar|sugar kam|kam cheeni|low sugar)\b/i, 'less sugar'],
  [/\b(sambar dip|dip)\b/i, 'sambar dip'],
  [/\b(extra chutney)\b/i, 'extra chutney'],
  [/\b(extra ghee)\b/i, 'extra ghee'],
  [/\b(strong)\b/i, 'strong'],
];

function extractModifiers(clause: string): string[] {
  const found = new Set<string>();
  for (const [pattern, canonical] of MODIFIER_SYNONYMS) {
    if (pattern.test(clause)) {
      found.add(canonical);
    }
  }
  return Array.from(found);
}

function hasExplicitQuantity(clause: string): boolean {
  if (/\b\d+\b/.test(clause)) return true;
  return Object.keys(NUMBER_WORDS).some((word) => new RegExp(`\\b${word}\\b`, 'i').test(clause));
}

function extractQuantity(clause: string): number {
  const digitMatch = clause.match(/\b(\d+)\b/);
  if (digitMatch) {
    return Math.max(1, Number(digitMatch[1]));
  }
  for (const [word, qty] of Object.entries(NUMBER_WORDS)) {
    const regex = new RegExp(`\\b${word}\\b`, 'i');
    if (regex.test(clause)) {
      return qty;
    }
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
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(normalized) && (!best || alias.length > best.len)) {
        best = { item, len: alias.length };
      }
    }
  }

  return best?.item ?? null;
}

/**
 * Local Milestone 2 Demo Mode parser.
 * Mirrors the /api/parse contract so Waiter UI interactions can be tested
 * before Milestone 6 connects the live backend + Gemini parser.
 */
export function runMockDemoParse(
  rawTranscript: string,
  menu: MenuItem[],
  currentLines: WaiterOrderLine[]
): ParseResponse {
  const text = rawTranscript.trim();
  const operations: ParseResponse['operations'] = [];
  const unavailable: ParseResponse['unavailable'] = [];
  const unknown: string[] = [];

  if (!text) {
    return { operations, unavailable, unknown };
  }

  // Strip table prefix like "Table six,"
  const withoutTable = text.replace(/\btable\s+(\d+|one|two|three|four|five|six|seven|eight)\b[,\s]*/i, '');

  // Handle "no spice at all" edit on an existing item
  if (/\bno spice at all\b/i.test(withoutTable)) {
    const matched = findMenuMatch(withoutTable, menu);
    const targetLine = matched
      ? currentLines.find((l) => l.menuItemId === matched.id && l.itemStatus !== 'removed')
      : currentLines.find((l) => l.modifiers.includes('less spicy'));
    if (targetLine) {
      if (targetLine.modifiers.includes('less spicy')) {
        operations.push({ op: 'remove_modifier', target: targetLine.lineId, modifier: 'less spicy' });
      }
      operations.push({ op: 'add_modifier', target: targetLine.lineId, modifier: 'no spice' });
      return { operations, unavailable, unknown };
    }
  }

  // Split into clauses while resolving inline self-corrections like "ek X, no wait, two X"
  const clauses = withoutTable
    .split(/\s*(?:,|\band\b|\baur\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const resolvedClauses: string[] = [];
  for (const clause of clauses) {
    if (/^(no wait|wait|alla alla|sorry|actually)\b/i.test(clause)) {
      const cleaned = clause.replace(/^(no wait|wait|alla alla|sorry|actually)\s*/i, '').trim();
      if (!cleaned) {
        // Standalone correction cue like "no wait" drops the previous clause
        resolvedClauses.pop();
        continue;
      }
      if (resolvedClauses.length > 0) {
        const prev = resolvedClauses[resolvedClauses.length - 1];
        const prevMatch = findMenuMatch(prev, menu);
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

  // Check for standalone "one no onion" split modifier or trailing modifier clauses
  for (let i = 0; i < resolvedClauses.length; i++) {
    const clause = resolvedClauses[i];
    if (!clause || /^(uh|um|madri|dena|beku)$/i.test(clause)) continue;

    // Handle explicit removal
    if (/^\b(remove|cancel|delete)\b/i.test(clause)) {
      const matched = findMenuMatch(clause, menu);
      if (matched) {
        const line = currentLines.find(
          (l) => l.menuItemId === matched.id && l.itemStatus !== 'removed'
        );
        if (line) {
          operations.push({ op: 'remove_item', target: line.lineId });
          continue;
        }
      }
    }

    // Check split-modifier or trailing-modifier clause right after an add_item
    const matched = findMenuMatch(clause, menu);
    const mods = extractModifiers(clause);
    if (!matched && mods.length > 0 && operations.length > 0) {
      const prevOp = operations[operations.length - 1];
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
        } else {
          for (const mod of mods) {
            if (!prevOp.modifiers.includes(mod)) {
              prevOp.modifiers.push(mod);
            }
          }
        }
        continue;
      }
    }

    // Ambiguous bare "dosa" without a specific dosa variant
    if (!matched && /\bdosa\b|\bdose\b/i.test(clause)) {
      operations.push({
        op: 'ask_question',
        question: 'Which dosa: Masala, Plain, Set, or Rava?',
        options: ['Masala Dosa', 'Plain Dosa', 'Set Dosa', 'Rava Dosa'],
      });
      return { operations, unavailable, unknown };
    }

    if (!matched) {
      // Check common unknown food words
      const unknownFoodMatch = clause.match(
        /\b(pizza|burger|pasta|sandwich|noodles|momos|biryani|fried rice|coke|pepsi)\b/i
      );
      if (unknownFoodMatch) {
        unknown.push(unknownFoodMatch[1].toLowerCase());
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
      });
      continue;
    }

    const qty = extractQuantity(clause);
    operations.push({
      op: 'add_item',
      menu_item_id: matched.id,
      quantity: qty,
      modifiers: mods,
    });
  }

  return { operations, unavailable, unknown };
}
