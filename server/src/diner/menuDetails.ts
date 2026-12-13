import fs from 'node:fs';
import path from 'node:path';
import { allergensOf, dietFlagsOf, type DinerMenuItem, type MenuItem, type SpiceLevel } from '@smartdine/shared';
import { REPO_ROOT } from '../env.js';

type Details = Pick<DinerMenuItem, 'description' | 'ingredients' | 'preparation' | 'spice_level' | 'is_veg' | 'protein_level' | 'tags'>;
type DetailedRow = MenuItem & Partial<Details>;

let cached: Record<string, Details> | null = null;

/** Dish details from data/menu_details.json, the source synced into menu_items. */
export function loadMenuDetails(): Record<string, Details> {
  if (cached) return cached;
  const raw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'menu_details.json'), 'utf-8')) as Record<string, unknown>;
  cached = Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith('_'))) as Record<string, Details>;
  return cached;
}

const NON_VEG = new Set(['egg', 'chicken', 'mutton', 'fish', 'prawn', 'meat']);

/**
 * The menu row as the diner sees it. Uses the database's detail columns when the
 * migration has filled them, else the JSON file, else safe guesses from the row.
 */
export function toDinerMenuItem(item: DetailedRow): DinerMenuItem {
  const file = loadMenuDetails()[item.id];
  const pick = <K extends keyof Details>(key: K, fallback: Details[K]): Details[K] => {
    const fromDb = item[key];
    const emptyDb = fromDb === undefined || fromDb === null || fromDb === '' || (Array.isArray(fromDb) && fromDb.length === 0);
    return (emptyDb ? (file?.[key] ?? fallback) : fromDb) as Details[K];
  };
  const ingredients = pick('ingredients', []);
  return {
    ...item,
    description: pick('description', ''),
    ingredients,
    allergens: allergensOf(ingredients, item.contains),
    diet_flags: dietFlagsOf(ingredients),
    preparation: pick('preparation', ''),
    spice_level: Math.max(0, Math.min(2, Number(pick('spice_level', 1)))) as SpiceLevel,
    // A non-veg tag in contains always wins over a stale veg flag
    is_veg: item.contains.some((c) => NON_VEG.has(c)) ? false : pick('is_veg', true),
    protein_level: Number(pick('protein_level', 1)),
    tags: pick('tags', []),
  };
}

export function isDrink(item: Pick<MenuItem, 'category'>) {
  return /beverage|drink/i.test(item.category);
}

/** Every ingredient word that can be avoided, mapped to what the menu calls it. */
const AVOID_ALIASES: Record<string, string> = {
  onion: 'onion', onions: 'onion', pyaz: 'onion', pyaaz: 'onion', eerulli: 'onion',
  garlic: 'garlic', lahsun: 'garlic', bellulli: 'garlic',
  egg: 'egg', eggs: 'egg', anda: 'egg', motte: 'egg',
  nut: 'nuts', nuts: 'nuts', peanut: 'nuts', peanuts: 'nuts', groundnut: 'nuts', groundnuts: 'nuts',
  cashew: 'nuts', cashews: 'nuts', almond: 'nuts', almonds: 'nuts', pistachio: 'nuts', pistachios: 'nuts',
  walnut: 'nuts', walnuts: 'nuts', 'tree nut': 'nuts', 'tree nuts': 'nuts', tree_nuts: 'nuts',
  mustard: 'mustard', sesame: 'sesame', til: 'sesame', gingelly: 'sesame',
  dairy: 'dairy', milk: 'dairy', curd: 'dairy', ghee: 'dairy', butter: 'dairy', lactose: 'dairy',
  paneer: 'dairy', cream: 'dairy', buttermilk: 'dairy', yogurt: 'dairy', khoa: 'dairy',
  gluten: 'gluten', wheat: 'gluten', maida: 'gluten', semolina: 'gluten', rava: 'gluten', barley: 'gluten',
  coconut: 'coconut',
};

export function normaliseAvoid(words: string[]): string[] {
  const out = new Set<string>();
  for (const w of words) {
    const key = w.trim().toLowerCase().replace(/^no\s+/, '');
    if (key === 'jain') {
      out.add('onion');
      out.add('garlic');
      continue;
    }
    if (key === 'vegan') {
      out.add('dairy');
      out.add('egg');
      continue;
    }
    const tag = AVOID_ALIASES[key];
    if (tag) out.add(tag);
  }
  return [...out];
}

/** True when the dish contains something to avoid, by tag, computed allergen/diet flag, or ingredient name. */
export function containsAvoided(item: DinerMenuItem, avoid: string[]): boolean {
  if (avoid.length === 0) return false;
  const tags = new Set<string>([
    ...item.contains,
    ...item.allergens,
    ...item.diet_flags,
  ]);
  if (tags.has('peanuts') || tags.has('tree_nuts')) {
    tags.add('nuts');
  }
  const ingredients = item.ingredients.join(' ').toLowerCase();
  return avoid.some((a) => {
    const norm = a.toLowerCase();
    if (tags.has(norm)) return true;
    if (norm === 'nuts') return /\b(cashew|almond|peanut|groundnut|pistachio|walnut|nut)s?\b/.test(ingredients);
    if (norm === 'dairy') return /\b(milk|curd|ghee|butter|paneer|cream|buttermilk|yogurt|khoa)\b/.test(ingredients);
    if (norm === 'gluten') return /\b(wheat|maida|semolina|rava|bun|parotta|barley)\b/.test(ingredients);
    return new RegExp(`\\b${norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`).test(ingredients);
  });
}
