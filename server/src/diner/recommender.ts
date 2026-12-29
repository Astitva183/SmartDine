import type { DinerLanguage, DinerMenuItem, DinerPreferences, SpiceLevel } from '@smartdine/shared';
import { containsAvoided, isDrink, normaliseAvoid } from './menuDetails.js';
import { SPICE_WORDS } from './strings.js';

/**
 * Rule-based recommendations, ported from the first SmartDine prototype. Used when
 * Gemini is off or fails, and to pull obvious preferences out of a message.
 */
export interface RuleQuery {
  budget?: number;
  veg?: boolean;
  nonVeg?: boolean;
  protein?: boolean;
  mild?: boolean;
  spicy?: boolean;
  karnataka?: boolean;
  combo?: boolean;
  explore?: boolean;
  sweet?: boolean;
  drink?: boolean;
  light?: boolean;
  avoid: string[];
  /** The message asked for suggestions at all */
  asksForIdeas: boolean;
}

export function readQuery(text: string): RuleQuery {
  const q = text.toLowerCase();
  const budgetMatch = q.match(/(?:under|below|within|budget|less than|upto|up to|max|₹|rs\.?|inr|से कम)\s*₹?\s*(\d{2,5})/) ?? q.match(/₹\s*(\d{2,5})/);
  const nonVeg = /non[- ]?veg|egg|anda|motte|chicken|meat|मांसाहारी|ಮಾಂಸಾಹಾರಿ|அசைவ|మాంసాహార|നോൺ/.test(q);
  const avoidWords: string[] = [];
  for (const m of q.matchAll(/\b(?:no|without|avoid|skip|allergic to|allergy to|bina|beda)\s+(tree nuts?|peanuts?|groundnuts?|[a-z]+)(?:\s+(?:and|or)\s+(tree nuts?|peanuts?|groundnuts?|[a-z]+))?/g)) {
    avoidWords.push(m[1]);
    if (m[2]) avoidWords.push(m[2]);
  }
  if (/\bjain\b/.test(q)) avoidWords.push('jain');
  if (/\bvegan\b/.test(q)) avoidWords.push('vegan');
  const r: RuleQuery = {
    budget: budgetMatch ? Number(budgetMatch[1]) : undefined,
    nonVeg,
    veg: !nonVeg && /\bveg|vegetarian|शाकाहारी|ಸಸ್ಯಾಹಾರಿ|சைவ|శాకాహార|വെജിറ്റേറിയൻ/.test(q),
    protein: /protein|प्रोटीन/.test(q),
    mild: /mild|not spicy|less spicy|no spice|kam teekha|हल्क|ಕಡಿಮೆ ಖಾರ|காரம் குறை|తక్కువ కారం|എരിവ് കുറ/.test(q),
    spicy: /\bspicy|hot\b|teekha|तीखा|ಖಾರ(?! ಕಡಿಮೆ)/.test(q) && !/not spicy|less spicy/.test(q),
    karnataka: /karnataka|traditional|local|authentic|कर्नाटक|ಕರ್ನಾಟಕ|கர்நாடக|కర్ణాటక|കർണാടക/.test(q),
    combo: /\b(meal|combo|combination|dinner|lunch|full)\b/.test(q),
    explore: /explore|unfamiliar|something new|surprise|try something/.test(q),
    sweet: /sweet|dessert|मीठा|ಸಿಹಿ/.test(q),
    drink: /drink|coffee|tea|chai|beverage|thirsty/.test(q) && !/\bno (coffee|tea)\b/.test(q),
    light: /light|healthy|not heavy|small/.test(q),
    avoid: normaliseAvoid(avoidWords),
    asksForIdeas: false,
  };
  r.asksForIdeas =
    /recommend|suggest|what should|what to (eat|order)|best|popular|famous|ideas?|options?|under|budget|explore|something|सुझाव|क्या खा|ಸಲಹೆ|பரிந்துரை|సూచన|നിർദ്ദേശ/.test(q) ||
    Boolean(r.budget || r.veg || r.nonVeg || r.protein || r.mild || r.spicy || r.karnataka || r.combo || r.explore || r.sweet || r.light);
  return r;
}

/** Preferences a message states outright, to remember for the rest of the visit. */
export function preferencesFromQuery(q: RuleQuery): DinerPreferences {
  const p: DinerPreferences = {};
  if (q.veg) p.veg_only = true;
  if (q.nonVeg) p.veg_only = false;
  if (q.avoid.length) p.avoid = q.avoid;
  if (q.mild) p.max_spice = 0;
  if (q.budget) p.budget = q.budget;
  return p;
}

export function mergePreferences(base: DinerPreferences, next: DinerPreferences): DinerPreferences {
  const out: DinerPreferences = { ...base };
  if (next.veg_only !== undefined) out.veg_only = next.veg_only;
  if (next.max_spice !== undefined) out.max_spice = next.max_spice;
  if (next.budget !== undefined) out.budget = next.budget;
  if (next.avoid?.length) out.avoid = [...new Set([...(base.avoid ?? []), ...normaliseAvoid(next.avoid)])];
  return out;
}

/** Hard filter every recommendation passes, whoever made it. */
export function fitsPreferences(item: DinerMenuItem, prefs: DinerPreferences): boolean {
  if (!item.available) return false;
  if (prefs.veg_only && !item.is_veg) return false;
  if (prefs.max_spice !== undefined && item.spice_level > prefs.max_spice) return false;
  if (containsAvoided(item, prefs.avoid ?? [])) return false;
  return true;
}

export function reasonFor(item: DinerMenuItem, q: RuleQuery, lang: DinerLanguage): string {
  const parts = [
    item.is_veg ? (lang === 'en' ? 'Vegetarian' : '🟢') : lang === 'en' ? 'Non-vegetarian' : '🔴',
    SPICE_WORDS[lang][item.spice_level as SpiceLevel],
    `₹${item.price}`,
    q.protein && item.protein_level >= 2 ? (lang === 'en' ? 'High protein' : 'protein') : '',
    q.karnataka && item.tags.includes('karnataka') ? (lang === 'en' ? 'Karnataka classic' : 'Karnataka') : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

export function recommendByRules(
  text: string,
  menu: DinerMenuItem[],
  prefs: DinerPreferences,
  lang: DinerLanguage
): { items: Array<{ item: DinerMenuItem; reason: string }>; total: number; query: RuleQuery } {
  const q = readQuery(text);
  const budget = q.budget ?? prefs.budget;
  const merged = mergePreferences(prefs, preferencesFromQuery(q));

  let r = menu.filter((m) => fitsPreferences(m, merged));
  if (budget && !q.combo) r = r.filter((m) => m.price <= budget);
  if (q.nonVeg) r = r.filter((m) => !m.is_veg);
  if (q.protein) r = r.filter((m) => m.protein_level >= 2);
  if (q.karnataka) r = r.filter((m) => m.tags.includes('karnataka'));
  if (q.sweet) r = r.filter((m) => m.tags.includes('sweet'));
  if (q.drink) r = r.filter((m) => isDrink(m));
  else if (!q.sweet) r = r.filter((m) => !isDrink(m) || q.combo);
  if (q.light) r = r.filter((m) => m.tags.includes('light') || m.spice_level === 0);
  if (q.spicy) r.sort((a, b) => b.spice_level - a.spice_level);
  if (q.mild) r.sort((a, b) => a.spice_level - b.spice_level);
  if (q.protein) r.sort((a, b) => b.protein_level - a.protein_level || a.price - b.price);
  if (q.explore) r.sort((a, b) => Number(b.tags.includes('traditional') || b.tags.includes('karnataka')) - Number(a.tags.includes('traditional') || a.tags.includes('karnataka')));
  if (!q.spicy && !q.mild && !q.protein && !q.explore) {
    // Signature dishes first, then cheaper
    r.sort((a, b) => Number(b.tags.includes('signature')) - Number(a.tags.includes('signature')) || a.price - b.price);
  }

  let total = 0;
  if (q.combo) {
    // One main, one more dish, and a drink, within budget
    const picked: DinerMenuItem[] = [];
    const mains = r.filter((m) => !isDrink(m) && !m.tags.includes('sweet'));
    const drinks = menu.filter((m) => isDrink(m) && fitsPreferences(m, merged));
    for (const m of [...mains.slice(0, 2), ...drinks.slice(0, 1)]) {
      if (!budget || total + m.price <= budget) {
        picked.push(m);
        total += m.price;
      }
    }
    r = picked;
  } else {
    r = r.slice(0, 4);
  }

  return { items: r.map((item) => ({ item, reason: reasonFor(item, q, lang) })), total, query: q };
}
