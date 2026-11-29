import {
  MENU_ITEMS,
  MENU_CATEGORIES,
  RESTAURANT_INFO,
  SUPPORTED_LANGUAGES,
} from '../shared/menuData.mjs';
import {
  getMenuOverrides,
  setMenuOverride,
  getSession,
  emitStoreEvent,
  createValidationError,
} from './store.mjs';

const ALLERGEN_EXPANSIONS = {
  peanut: ['peanuts'],
  peanuts: ['peanuts'],
  groundnut: ['peanuts'],
  groundnuts: ['peanuts'],
  nut: ['peanuts', 'cashews', 'almonds', 'pistachios', 'tree nuts'],
  nuts: ['peanuts', 'cashews', 'almonds', 'pistachios', 'tree nuts'],
  'tree nut': ['cashews', 'almonds', 'pistachios', 'tree nuts'],
  'tree nuts': ['cashews', 'almonds', 'pistachios', 'tree nuts'],
  cashew: ['cashews'],
  cashews: ['cashews'],
  almond: ['almonds'],
  almonds: ['almonds'],
  badam: ['almonds'],
  pistachio: ['pistachios'],
  pistachios: ['pistachios'],
  dairy: ['dairy'],
  milk: ['dairy'],
  lactose: ['dairy'],
  ghee: ['dairy'],
  curd: ['dairy'],
  yogurt: ['dairy'],
  butter: ['dairy'],
  gluten: ['gluten'],
  wheat: ['gluten'],
  maida: ['gluten'],
  rava: ['gluten'],
  semolina: ['gluten'],
};

const CATEGORY_ALIASES = {
  breakfast: 'Breakfast',
  tiffin: 'Breakfast',
  tiffins: 'Breakfast',
  morning: 'Breakfast',
  meal: 'Meals',
  meals: 'Meals',
  lunch: 'Meals',
  dinner: 'Meals',
  main: 'Meals',
  mains: 'Meals',
  snack: 'Snacks',
  snacks: 'Snacks',
  starter: 'Snacks',
  starters: 'Snacks',
  evening: 'Snacks',
  dessert: 'Desserts',
  desserts: 'Desserts',
  sweet: 'Desserts',
  sweets: 'Desserts',
  beverage: 'Beverages',
  beverages: 'Beverages',
  drink: 'Beverages',
  drinks: 'Beverages',
};

const QUERY_STOP_WORDS = new Set(['with', 'and', 'the', 'for', 'in', 'a', 'an', 'of']);

function cloneDish(dish) {
  return structuredClone(dish);
}

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[-_/.,!?()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalizeIndianDishText(value) {
  return normalizeText(value)
    .replace(/\bbhath\b/g, 'bath')
    .replace(/\bbhaat\b/g, 'bath')
    .replace(/\bdose\b/g, 'dosa')
    .replace(/\bmasale\b/g, 'masala')
    .replace(/\bvade\b/g, 'vada')
    .replace(/\bwada\b/g, 'vada')
    .replace(/\bwade\b/g, 'vada')
    .replace(/\brotti\b/g, 'roti')
    .replace(/\bsambhar\b/g, 'sambar')
    .replace(/\bbiriyani\b/g, 'biryani')
    .replace(/\bkaapi\b/g, 'coffee')
    .replace(/\bpaak\b/g, 'pak')
    .replace(/\bwith\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAllergenInput(input) {
  if (!input) return [];
  const rawList = Array.isArray(input) ? input : String(input).split(',');
  return rawList.map((item) => normalizeText(item)).filter(Boolean);
}

function expandAllergenTokens(allergens) {
  const expanded = new Set();
  for (const raw of normalizeAllergenInput(allergens)) {
    const mapped = ALLERGEN_EXPANSIONS[raw];
    if (mapped) {
      for (const token of mapped) expanded.add(token);
    } else {
      expanded.add(raw);
    }
  }
  return expanded;
}

export function dishContainsAllergens(dish, allergies) {
  const excluded = expandAllergenTokens(allergies);
  if (excluded.size === 0) return false;
  const dishAllergens = (dish.allergens || []).map((a) => normalizeText(a));
  return dishAllergens.some((a) => excluded.has(a));
}

export function checkDishDietaryConflicts(dish, dietaryPrefs = {}) {
  const conflicts = [];
  if (dietaryPrefs.vegetarian && dish.diet !== 'veg') {
    conflicts.push('non-vegetarian');
  }
  if (dietaryPrefs.vegan && !dish.isVegan) {
    conflicts.push('non-vegan');
  }
  if (dietaryPrefs.jain && !dish.isJainFriendly) {
    conflicts.push('not Jain-friendly');
  }
  if (dietaryPrefs.noOnionGarlic && dish.containsOnionGarlic) {
    conflicts.push('contains onion/garlic');
  }
  const excluded = expandAllergenTokens(dietaryPrefs.allergies);
  const matchingAllergens = (dish.allergens || []).filter((a) =>
    excluded.has(normalizeText(a))
  );
  if (matchingAllergens.length > 0) {
    conflicts.push(`contains allergen(s): ${matchingAllergens.join(', ')}`);
  }
  return conflicts;
}

/**
 * Return the full menu overlaid with persisted availability overrides.
 */
export function getEffectiveMenu({ includeUnavailable = true } = {}) {
  const overrides = getMenuOverrides();
  const items = MENU_ITEMS.map((item) => {
    const override = overrides[item.id];
    const dish = cloneDish(item);
    if (override && typeof override.available === 'boolean') {
      dish.available = override.available;
    }
    return dish;
  });
  return includeUnavailable ? items : items.filter((d) => d.available);
}

/**
 * Resolve a dish by id, English name, regional scripts, aliases, or unique fuzzy match.
 * Returns { dish, ambiguous, candidates }.
 */
export function resolveDish(dishIdOrName) {
  const raw = String(dishIdOrName ?? '').trim();
  if (!raw) {
    return { dish: null, ambiguous: false, candidates: [] };
  }

  const menu = getEffectiveMenu({ includeUnavailable: true });
  const rawLower = raw.toLowerCase();
  const norm = normalizeText(raw);
  const canon = canonicalizeIndianDishText(raw);

  // 1. Exact ID match
  const byId = menu.find((d) => d.id.toLowerCase() === rawLower);
  if (byId) return { dish: byId, ambiguous: false, candidates: [byId] };

  // 2. Exact English name / transliteration
  const byEn = menu.find(
    (d) =>
      d.transliteration.toLowerCase() === rawLower ||
      d.name.en.toLowerCase() === rawLower ||
      normalizeText(d.transliteration) === norm
  );
  if (byEn) return { dish: byEn, ambiguous: false, candidates: [byEn] };

  // 3. Exact regional script match (kn, hi, ta, te)
  const byScript = menu.find((d) =>
    Object.values(d.name || {}).some((val) => String(val).trim() === raw)
  );
  if (byScript) return { dish: byScript, ambiguous: false, candidates: [byScript] };

  // 4. Exact alias match
  const byAlias = menu.find((d) =>
    (d.aliases || []).some((a) => a.toLowerCase() === rawLower || normalizeText(a) === norm)
  );
  if (byAlias) return { dish: byAlias, ambiguous: false, candidates: [byAlias] };

  // 5. Canonical transliteration match (e.g. "masale dose", "idli wada")
  if (canon) {
    const canonMatches = menu.filter((d) => {
      const candidates = [
        d.id,
        d.transliteration,
        d.name.en,
        ...(d.aliases || []),
      ];
      return candidates.some((c) => canonicalizeIndianDishText(c) === canon);
    });
    if (canonMatches.length === 1) {
      return { dish: canonMatches[0], ambiguous: false, candidates: canonMatches };
    }
    if (canonMatches.length > 1) {
      return { dish: null, ambiguous: true, candidates: canonMatches };
    }
  }

  // 6. Partial / substring match across names and aliases
  const partialMatches = menu.filter((d) => {
    const names = [
      d.id,
      d.transliteration,
      ...Object.values(d.name || {}),
      ...(d.aliases || []),
    ];
    return names.some((n) => {
      const nNorm = normalizeText(n);
      const nCanon = canonicalizeIndianDishText(n);
      return (
        n.toLowerCase().includes(rawLower) ||
        (norm && nNorm.includes(norm)) ||
        (canon && nCanon.includes(canon))
      );
    });
  });

  if (partialMatches.length === 1) {
    return { dish: partialMatches[0], ambiguous: false, candidates: partialMatches };
  }
  if (partialMatches.length > 1) {
    return { dish: null, ambiguous: true, candidates: partialMatches };
  }

  return { dish: null, ambiguous: false, candidates: [] };
}

/**
 * Fetch a single dish by id, English name, regional script, or alias.
 * Returns null if not found or ambiguous.
 */
export function getDishDetails(dishIdOrName) {
  const { dish } = resolveDish(dishIdOrName);
  return dish;
}

function normalizeCategoryFilter(category) {
  if (!category) return null;
  const norm = normalizeText(category);
  if (CATEGORY_ALIASES[norm]) return CATEGORY_ALIASES[norm];
  const exact = MENU_CATEGORIES.find((c) => c.toLowerCase() === norm);
  return exact || String(category).trim();
}

function normalizeDietFilter(diet) {
  if (!diet) return null;
  const norm = normalizeText(diet);
  if (['veg', 'vegetarian'].includes(norm)) return 'veg';
  if (['non veg', 'non-veg', 'nonveg', 'meat', 'chicken'].includes(norm)) return 'non-veg';
  return norm;
}

function buildSearchCorpus(dish) {
  return normalizeText(
    [
      dish.id,
      dish.transliteration,
      dish.category,
      dish.diet,
      dish.description,
      ...Object.values(dish.name || {}),
      ...(dish.aliases || []),
      ...(dish.ingredients || []),
    ].join(' ')
  );
}

/**
 * Search and filter menu items while strictly respecting dietary preferences and availability
 * unless explicitly overridden for inspection.
 */
export function searchMenu(filters = {}) {
  const {
    tableId,
    dietaryPrefs: explicitPrefs,
    overrideDietaryPrefs = false,
    ignoreDietaryPrefs = false,
    query,
    category,
    maxPrice,
    minPrice,
    diet,
    vegan,
    jainFriendly,
    jain,
    noOnionGarlic,
    maxSpice,
    excludeAllergens,
    availableOnly = true,
  } = filters || {};

  const skipPrefs = Boolean(overrideDietaryPrefs || ignoreDietaryPrefs);

  let sessionPrefs = {};
  if (!skipPrefs && tableId !== undefined && tableId !== null && tableId !== '') {
    sessionPrefs = getSession(tableId).dietaryPrefs || {};
  }

  const passedPrefs = !skipPrefs && explicitPrefs ? explicitPrefs : {};
  const mergedPrefs = {
    vegetarian: Boolean(sessionPrefs.vegetarian || passedPrefs.vegetarian),
    vegan: Boolean(sessionPrefs.vegan || passedPrefs.vegan || vegan),
    jain: Boolean(sessionPrefs.jain || passedPrefs.jain || jainFriendly || jain),
    noOnionGarlic: Boolean(
      sessionPrefs.noOnionGarlic ||
        passedPrefs.noOnionGarlic ||
        noOnionGarlic ||
        sessionPrefs.jain ||
        passedPrefs.jain ||
        jainFriendly ||
        jain
    ),
    allergies: [
      ...(sessionPrefs.allergies || []),
      ...(passedPrefs.allergies || []),
      ...normalizeAllergenInput(excludeAllergens),
    ],
  };

  const normalizedCategory = normalizeCategoryFilter(category);
  const normalizedDiet = normalizeDietFilter(diet);
  const minP = minPrice !== undefined && minPrice !== null && minPrice !== '' ? Number(minPrice) : null;
  const maxP = maxPrice !== undefined && maxPrice !== null && maxPrice !== '' ? Number(maxPrice) : null;
  const maxS = maxSpice !== undefined && maxSpice !== null && maxSpice !== '' ? Number(maxSpice) : null;

  const queryRaw = String(query ?? '').trim();
  const queryNorm = normalizeText(queryRaw);
  const queryCanon = canonicalizeIndianDishText(queryRaw);
  const queryTokens = queryNorm
    .split(' ')
    .filter((t) => t && !QUERY_STOP_WORDS.has(t));

  let results = getEffectiveMenu({ includeUnavailable: availableOnly === false });

  results = results.filter((dish) => {
    if (availableOnly !== false && !dish.available) return false;

    // Enforce dietary preferences
    if (mergedPrefs.vegetarian && dish.diet !== 'veg') return false;
    if (mergedPrefs.vegan && !dish.isVegan) return false;
    if (mergedPrefs.jain && !dish.isJainFriendly) return false;
    if (mergedPrefs.noOnionGarlic && dish.containsOnionGarlic) return false;
    if (dishContainsAllergens(dish, mergedPrefs.allergies)) return false;

    // Explicit query filters
    if (normalizedCategory && dish.category.toLowerCase() !== normalizedCategory.toLowerCase()) {
      return false;
    }
    if (normalizedDiet && dish.diet !== normalizedDiet) return false;
    if (Number.isFinite(minP) && dish.price < minP) return false;
    if (Number.isFinite(maxP) && dish.price > maxP) return false;
    if (Number.isFinite(maxS) && dish.spiceLevel > maxS) return false;

    if (queryRaw) {
      const nameFields = [
        dish.id,
        dish.transliteration,
        ...Object.values(dish.name || {}),
        ...(dish.aliases || []),
      ];
      const directScriptMatch = nameFields.some((f) =>
        String(f).toLowerCase().includes(queryRaw.toLowerCase())
      );
      if (directScriptMatch) return true;

      const corpus = buildSearchCorpus(dish);
      const corpusCanon = canonicalizeIndianDishText(corpus);
      if (queryNorm && corpus.includes(queryNorm)) return true;
      if (queryCanon && corpusCanon.includes(queryCanon)) return true;

      if (queryTokens.length > 0) {
        const allTokensMatch = queryTokens.every((token) => {
          const canonToken = canonicalizeIndianDishText(token);
          return corpus.includes(token) || (canonToken && corpusCanon.includes(canonToken));
        });
        if (allTokensMatch) return true;
      }
      return false;
    }

    return true;
  });

  if (queryRaw) {
    results.sort((a, b) => {
      const aName = normalizeText(
        [a.transliteration, ...Object.values(a.name || {}), ...(a.aliases || [])].join(' ')
      );
      const bName = normalizeText(
        [b.transliteration, ...Object.values(b.name || {}), ...(b.aliases || [])].join(' ')
      );
      const aScore = aName.includes(queryNorm) ? 1 : 0;
      const bScore = bName.includes(queryNorm) ? 1 : 0;
      return bScore - aScore;
    });
  }

  return results;
}

/**
 * Find similar available alternatives for a sold-out or unavailable dish,
 * respecting the caller's dietary preferences.
 */
export function findSimilarAvailableDishes(
  targetDish,
  { dietaryPrefs = {}, limit = 3 } = {}
) {
  if (!targetDish) return [];
  const candidates = searchMenu({
    dietaryPrefs,
    availableOnly: true,
  }).filter((dish) => dish.id !== targetDish.id);

  const scored = candidates.map((dish) => {
    let score = 0;
    if (dish.category === targetDish.category) score += 50;
    if (dish.diet === targetDish.diet) score += 30;
    if (Math.abs(dish.spiceLevel - targetDish.spiceLevel) <= 1) score += 15;
    if (Math.abs(dish.price - targetDish.price) <= 60) score += 10;
    return { dish, score };
  });

  scored.sort((a, b) => b.score - a.score || a.dish.price - b.dish.price);
  return scored.slice(0, limit).map((entry) => entry.dish);
}

/**
 * Kitchen/staff control: update live availability of a dish and emit menu_updated.
 */
export function setDishAvailability({ dishId, available } = {}) {
  if (typeof available !== 'boolean') {
    throw createValidationError(
      'available must be a boolean (true or false).',
      'INVALID_AVAILABILITY'
    );
  }
  const { dish, ambiguous } = resolveDish(dishId);
  if (!dish) {
    return {
      ok: false,
      code: ambiguous ? 'AMBIGUOUS_DISH' : 'DISH_NOT_FOUND',
      error: ambiguous
        ? `Multiple dishes match "${dishId}". Please specify exact dishId.`
        : `Dish "${dishId}" not found on menu.`,
    };
  }

  setMenuOverride(dish.id, { available });
  const updatedDish = getDishDetails(dish.id);
  emitStoreEvent('menu_updated', {
    dishId: updatedDish.id,
    available: updatedDish.available,
    dish: updatedDish,
  });

  return {
    ok: true,
    dish: updatedDish,
  };
}

export { RESTAURANT_INFO, MENU_CATEGORIES, SUPPORTED_LANGUAGES };
