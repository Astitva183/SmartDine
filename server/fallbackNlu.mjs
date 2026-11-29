import {
  SUPPORTED_LANGUAGE_CODES,
  getDishDisplayName,
} from '../shared/menuData.mjs';
import {
  normalizeTableId,
  normalizeLanguageCode,
  normalizeDietaryPrefs,
  getSession,
  updateSession,
  appendSessionHistory,
} from './store.mjs';
import {
  getEffectiveMenu,
  resolveDish,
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

const SCRIPT_REGEXES = {
  hi: /[\u0900-\u097F]/g,
  kn: /[\u0C80-\u0CFF]/g,
  ta: /[\u0B80-\u0BFF]/g,
  te: /[\u0C00-\u0C7F]/g,
};

// Strong Romanized vocabulary per Indic language (avoiding dish-name words & ambiguous English words).
const ROMANIZED_INDIC_KEYWORDS = {
  hi: {
    strong: [
      'mujhe', 'mujhko', 'humko', 'hamein', 'hamara', 'mera', 'mere', 'meri',
      'aapka', 'kya', 'kyun', 'kaise', 'kaisa', 'kaisi', 'kitna', 'kitne', 'kitni',
      'rupaye', 'rupaiye', 'andar', 'batao', 'bataiye', 'dikhao', 'dikhaiye',
      'chahiye', 'chaahiye', 'chahie', 'karo', 'kariye', 'kijiye', 'kardo',
      'hatao', 'nikalo', 'jodo', 'daalo', 'dalo', 'milega', 'milta', 'milti',
      'nahi', 'nahin', 'haan', 'haanji', 'hanji', 'theek', 'thik', 'accha', 'achha',
      'bahut', 'zyada', 'teekha', 'tikha', 'mirchi', 'pyaaz', 'pyaz', 'lahsun',
      'lehsun', 'bina', 'shakahari', 'masalahari', 'khana', 'nashta', 'bhojan',
      'mithai', 'paani', 'bulaiye', 'bulao', 'bhejo', 'rakho', 'shukriya',
      'dhanyavaad', 'dhanyawad', 'bilkul', 'saaku', 'kuch', 'koi', 'aur',
      'mein', 'lagao', 'badlo', 'ruko', 'pakka', 'iske', 'isme', 'usme',
    ],
    medium: ['hai', 'hain', 'ek', 'teen', 'chaar', 'paanch', 'kam', 'ke', 'ki', 'ko', 'ka', 'se', 'mat', 'ji', 'namaste', 'pe'],
  },
  kn: {
    strong: [
      'nanage', 'nange', 'namage', 'nanna', 'ninna', 'neevu', 'enu', 'yenu',
      'yavudu', 'yaavudu', 'eshtu', 'yeshtu', 'hege', 'olage', 'olagade',
      'kelage', 'kodi', 'kodri', 'kodu', 'beku', 'beda', 'maadi', 'madi',
      'maadu', 'madu', 'haaki', 'haki', 'haaku', 'tegi', 'tegeyiri', 'torsi',
      'torisi', 'heli', 'helri', 'helu', 'ideya', 'idya', 'idheya', 'houdu',
      'howdu', 'chennagi', 'tumba', 'thumba', 'swalpa', 'jaasti', 'jasti',
      'kaara', 'eerulli', 'irulli', 'bellulli', 'illade', 'thindi', 'tindi',
      'oota', 'uta', 'sihiyada', 'tampu', 'kariyiri', 'dhanyavada',
      'dhanyavadagalu', 'namaskara', 'ondu', 'eradu', 'mooru', 'nalku',
      'aidu', 'rupayi', 'rupai', 'kalisiri', 'kalisi', 'saaku', 'gottilla',
      'gottu', 'maadbeku', 'madbeku', 'mattu', 'athava', 'kinta', 'kadime',
      'idaralli', 'adaralli',
    ],
    medium: ['sari', 'seri', 'illa', 'kari', 'neeru', 'bittu', 'jote', 'andre', 'yake'],
  },
  ta: {
    strong: [
      'enakku', 'enaku', 'engalukku', 'ungalukku', 'neenga', 'enna', 'ennadhu',
      'evvalavu', 'evlo', 'eppadi', 'ulle', 'kulla', 'kulle', 'kudunga',
      'kodunga', 'kudu', 'venum', 'vendum', 'vendaam', 'vendam', 'pannunga',
      'pannu', 'podunga', 'podu', 'edunga', 'neekunga', 'kaatunga', 'kaattu',
      'sollunga', 'sollu', 'irukka', 'iruka', 'irukku', 'illai', 'aama',
      'aamaam', 'aamam', 'nalla', 'romba', 'konjam', 'adhigam', 'vengayam',
      'poondu', 'illaama', 'illama', 'saapadu', 'sapadu', 'palagaram',
      'inippu', 'sooda', 'thanni', 'tanni', 'koopdunga', 'kupdunga',
      'anuppunga', 'nandri', 'vanakkam', 'onnu', 'moonu', 'naalu', 'anju',
      'ruba', 'rooba', 'podhum', 'pothum', 'matrum', 'alladhu', 'kuraiva',
      'maathunga', 'idhula', 'adhula',
    ],
    medium: ['oru', 'rendu', 'kaaram', 'sari', 'seri', 'illa', 'unga', 'kooda', 'kammi'],
  },
  te: {
    strong: [
      'naaku', 'naku', 'maaku', 'maku', 'meeku', 'meeru', 'emi', 'emiti',
      'enti', 'yenti', 'ekkada', 'entha', 'lopala', 'lopal', 'kante',
      'takkuva', 'takuva', 'ivvandi', 'ivvu', 'kavali', 'kaavali', 'vaddu',
      'oddhu', 'cheyyandi', 'cheyandi', 'cheyyi', 'veyyandi', 'veyandi',
      'teeyandi', 'teeseyandi', 'chupinchandi', 'choopinchandi', 'cheppandi',
      'cheppu', 'undaa', 'unda', 'undi', 'ledhu', 'ledu', 'avunu', 'aunu',
      'avunandi', 'baagundi', 'bagundi', 'chaala', 'chala', 'konchem',
      'ekkuva', 'ullipaya', 'ullipayalu', 'vellulli', 'lekunda', 'bhojanam',
      'teepi', 'vediga', 'neellu', 'pilavandi', 'pampandi', 'pampinchandi',
      'dhanyavadalu', 'dhanyavaadalu', 'namaskaram', 'okati', 'moodu',
      'naalugu', 'aidu', 'rupayalu', 'roopayalu', 'chaalu', 'chalu',
      'mariyu', 'marchandi', 'deentlo', 'daantlo', 'inkoka',
    ],
    medium: ['oka', 'rendu', 'kaaram', 'sare', 'namaste', 'kooda', 'tindi'],
  },
};

// English grammar/function words that identify English sentences (excluding ambiguous single tokens like yes/no/ok/confirm/cancel and borrowed food nouns).
const ENGLISH_GRAMMAR_WORDS = new Set([
  'what', 'which', 'who', 'where', 'when', 'why', 'how',
  'is', 'are', 'was', 'were', 'am', 'be', 'been',
  'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'may',
  'have', 'has', 'had', 'want', 'need', 'like', 'love', 'prefer',
  'show', 'tell', 'give', 'suggest', 'recommend', 'explain', 'describe',
  'add', 'remove', 'delete', 'update', 'change', 'modify', 'place', 'submit', 'view', 'check', 'call',
  'i', 'im', 'you', 'we', 'they', 'it', 'its', 'my', 'your', 'our', 'me', 'us', 'them',
  'the', 'this', 'that', 'these', 'those', 'there', 'here',
  'with', 'without', 'under', 'below', 'less', 'than', 'within', 'between', 'about', 'for', 'from', 'into',
  'and', 'or', 'but', 'not', 'dont', 'please', 'thanks', 'thank',
  'many', 'much', 'any', 'some', 'allergic', 'allergy', 'ingredients', 'allergens',
  'available', 'sold', 'out', 'menu', 'waiter', 'cart', 'order',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
]);

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, single: 1,
  two: 2, couple: 2, pair: 2,
  three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, एक: 1,
  दो: 2,
  teen: 3, तीन: 3,
  chaar: 4, char: 4, चार: 4,
  paanch: 5, panch: 5, पांच: 5, पाँच: 5,
  chhah: 6, saat: 7, aath: 8, nau: 9, das: 10,
  ondu: 1, ಒಂದು: 1,
  eradu: 2, ಎರಡು: 2,
  mooru: 3, muru: 3, ಮೂರು: 3,
  nalku: 4, naalku: 4, ನಾಲ್ಕು: 4,
  aidu: 5, ಐದು: 5, ಐದ: 5,
  onnu: 1, oru: 1, ஒன்று: 1, ஒரு: 1,
  rendu: 2, இரண்டு: 2, రెండు: 2,
  moonu: 3, மூன்று: 3,
  naalu: 4, நான்கு: 4,
  anju: 5, ஐந்து: 5,
  okati: 1, oka: 1, ఒకటి: 1, ఒక: 1,
  moodu: 3, మూడు: 3,
  naalugu: 4, నాలుగు: 4,
  aidu_te: 5, ఐదు: 5,
};

const ALLERGEN_KEYWORDS = [
  { key: 'peanuts', terms: ['peanuts', 'peanut', 'groundnuts', 'groundnut', 'moongfali', 'mungfali', 'मूंगफली', 'ಶೇಂಗಾ', 'ಕಡಲೆಕಾಯಿ', 'shenga', 'kadalekayi', 'வேர்க்கடலை', 'verkadalai', 'వేరుశనగ', 'verusenaga', 'palli'] },
  { key: 'cashews', terms: ['cashews', 'cashew', 'kaju', 'काजू', 'ಗೋಡಂಬಿ', 'godambi', 'முந்திரி', 'mundiri', 'జీడిపప్పు', 'jeedipappu'] },
  { key: 'almonds', terms: ['almonds', 'almond', 'badam', 'बादाम', 'ಬಾದಾಮಿ', 'badami', 'பாதாம்', 'బాదం'] },
  { key: 'pistachios', terms: ['pistachios', 'pistachio', 'pista', 'पिस्ता', 'ಪಿಸ್ತಾ', 'பிஸ்தா', 'పిస్తా'] },
  { key: 'dairy', terms: ['dairy', 'milk', 'lactose', 'ghee', 'curd', 'yogurt', 'butter', 'दूध', 'डेयरी', 'घी', 'दही', 'ಹಾಲು', 'ಡೈರಿ', 'ತುಪ್ಪ', 'ಮೊಸರು', 'பால்', 'நெய்', 'தயிர்', 'పాలు', 'నెయ్యి', 'పెరుగు'] },
  { key: 'gluten', terms: ['gluten', 'wheat', 'maida', 'semolina', 'rava', 'ग्लूटेन', 'गेहूं', 'मैदा', 'ಗ್ಲುಟನ್', 'ಗೋಧಿ', 'ಮೈದಾ', 'கோதுமை', 'மைதா', 'గోధుమ', 'మైదా'] },
  { key: 'nuts', terms: ['tree nuts', 'tree nut', 'nuts', 'nut'] },
];

const DISH_ALIAS_PLURALS = [
  ['masala dosas', 'masala dosa'],
  ['neer dosas', 'neer dosa'],
  ['set dosas', 'set dosa'],
  ['dosas', 'dosa'],
  ['idlis', 'idli'],
  ['vadas', 'vada'],
  ['wadas', 'vada'],
  ['vades', 'vada'],
  ['rotis', 'roti'],
  ['rottis', 'rotti'],
  ['coffees', 'coffee'],
  ['kaapis', 'coffee'],
  ['buns', 'mangalore buns'],
];

const CATEGORY_PATTERNS = [
  { category: 'Breakfast', terms: ['breakfast', 'tiffin', 'tiffins', 'morning', 'nashta', 'नाश्ता', 'ತಿಂಡಿ', 'thindi', 'tindi', 'டிபன்', 'உணவு காலை', 'టిఫిన్'] },
  { category: 'Meals', terms: ['meals', 'meal', 'lunch', 'dinner', 'main course', 'mains', 'khana', 'bhojan', 'खाना', 'भोजन', 'ಊಟ', 'oota', 'uta', 'சாப்பாடு', 'saapadu', 'sapadu', 'భోజనం', 'bhojanam'] },
  { category: 'Snacks', terms: ['snacks', 'snack', 'starter', 'starters', 'evening', 'chaat', 'स्नैक्स', 'नाश्ते', 'ತಿಂಡಿಗಳು', 'ಸ್ನ್ಯಾಕ್ಸ್', 'சிற்றுண்டி', 'palagaram', 'స్నాక్స్'] },
  { category: 'Desserts', terms: ['desserts', 'dessert', 'sweets', 'sweet', 'mithai', 'मिठाई', 'स्वीट', 'ಸಿಹಿ', 'sihiyada', 'இனிப்பு', 'inippu', 'తీపి', 'teepi', 'స్వీట్'] },
  { category: 'Beverages', terms: ['beverages', 'beverage', 'drinks', 'drink', 'पेय', 'ड्रिंक', 'ಕುಡಿಯುವ', 'ಪಾನೀಯ', 'பானம்', 'పానీయం'] },
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenizeLatin(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Strip dish names from text before scoring Romanized English vs Indic grammar,
 * so dish names like "Khara Bath" or "Masala Dosa" don't skew language detection.
 */
function stripDishTokensForLangDetect(text) {
  let cleaned = String(text || '').toLowerCase();
  const menu = getEffectiveMenu({ includeUnavailable: true });
  const phrases = [];
  for (const dish of menu) {
    phrases.push(dish.transliteration, dish.name?.en, ...(dish.aliases || []));
  }
  phrases.sort((a, b) => String(b || '').length - String(a || '').length);
  for (const p of phrases) {
    if (!p || p.length < 4) continue;
    cleaned = cleaned.replace(new RegExp(`\\b${escapeRegex(p.toLowerCase())}\\b`, 'g'), ' ');
  }
  return cleaned;
}

/**
 * Auto-detect en | hi | kn | ta | te from Unicode scripts and Romanized keywords.
 * Falls back cleanly to `fallbackLanguage` for ambiguous inputs like "yes" or "2".
 */
export function detectLanguage(text, fallbackLanguage = 'en') {
  const safeFallback = SUPPORTED_LANGUAGE_CODES.includes(fallbackLanguage)
    ? fallbackLanguage
    : 'en';
  const raw = String(text ?? '').trim();
  if (!raw) return safeFallback;

  // 1. Unicode script detection
  const scriptCounts = {
    hi: (raw.match(SCRIPT_REGEXES.hi) || []).length,
    kn: (raw.match(SCRIPT_REGEXES.kn) || []).length,
    ta: (raw.match(SCRIPT_REGEXES.ta) || []).length,
    te: (raw.match(SCRIPT_REGEXES.te) || []).length,
  };
  let topScriptLang = null;
  let topScriptCount = 0;
  for (const [lang, count] of Object.entries(scriptCounts)) {
    if (count > topScriptCount) {
      topScriptCount = count;
      topScriptLang = lang;
    }
  }
  if (topScriptLang && topScriptCount > 0) {
    return topScriptLang;
  }

  // 2. Explicit language switch requests
  const lower = raw.toLowerCase().trim();
  const explicitSwitchPatterns = [
    { lang: 'en', re: /\b(?:speak|talk|reply|answer|switch|change|continue)\s+(?:to\s+|in\s+)?english\b|\benglish\s+please\b|^english$/i },
    { lang: 'hi', re: /\b(?:speak|talk|reply|answer|switch|change|continue)\s+(?:to\s+|in\s+)?hindi\b|\bhindi\s+(?:mein|me|please)\b|^hindi$/i },
    { lang: 'kn', re: /\b(?:speak|talk|reply|answer|switch|change|continue)\s+(?:to\s+|in\s+)?kannada\b|\bkannada(?:dalli)?\s*(?:please)?$/i },
    { lang: 'ta', re: /\b(?:speak|talk|reply|answer|switch|change|continue)\s+(?:to\s+|in\s+)?tamil\b|\btamil(?:il)?\s*(?:please)?$/i },
    { lang: 'te', re: /\b(?:speak|talk|reply|answer|switch|change|continue)\s+(?:to\s+|in\s+)?telugu\b|\btelugu(?:lo)?\s*(?:please)?$/i },
  ];
  for (const { lang, re } of explicitSwitchPatterns) {
    if (re.test(lower)) return lang;
  }

  // 3. Ambiguous short utterances ("yes", "no", "ok", "confirm", "cancel", numbers)
  const strippedPunct = lower.replace(/[.!?,;:'"()]+/g, ' ').trim();
  if (
    /^\d+$/.test(strippedPunct) ||
    /^(?:yes|yeah|yep|yup|no|nope|ok|okay|confirm|confirmed|cancel|sure|fine|thanks|thank you)$/i.test(
      strippedPunct
    )
  ) {
    return safeFallback;
  }

  // 4. Score Romanized Indic keywords vs genuine English grammar
  const cleaned = stripDishTokensForLangDetect(raw);
  const tokens = tokenizeLatin(cleaned);
  if (tokens.length === 0) {
    return safeFallback;
  }

  const scores = { hi: 0, kn: 0, ta: 0, te: 0 };
  for (const lang of ['hi', 'kn', 'ta', 'te']) {
    const strongSet = new Set(ROMANIZED_INDIC_KEYWORDS[lang].strong);
    const mediumSet = new Set(ROMANIZED_INDIC_KEYWORDS[lang].medium);
    for (const tok of tokens) {
      if (strongSet.has(tok)) scores[lang] += 3;
      else if (mediumSet.has(tok)) scores[lang] += 1;
    }
  }

  // Special case: "do" in Hindi ("do masala dosa") vs English ("do you have")
  const rawTokens = tokenizeLatin(raw);
  for (let i = 0; i < rawTokens.length; i++) {
    if (rawTokens[i] === 'do') {
      const next = rawTokens[i + 1] || '';
      if (!['you', 'we', 'they', 'i', 'not', 'it'].includes(next) && i > 0) {
        scores.hi += 1.5;
      } else if (i === 0 && next && !['you', 'we', 'they', 'i', 'not'].includes(next)) {
        scores.hi += 1.5;
      }
    }
  }

  const maxIndicScore = Math.max(...Object.values(scores));
  if (maxIndicScore >= 2) {
    const tied = Object.entries(scores)
      .filter(([, s]) => s === maxIndicScore)
      .map(([l]) => l);
    if (tied.includes(safeFallback)) return safeFallback;
    return tied[0];
  }

  // If weak medium Indic hit (e.g. "sari" or "illa" or "haan" alone)
  if (maxIndicScore >= 1) {
    const tied = Object.entries(scores)
      .filter(([, s]) => s === maxIndicScore)
      .map(([l]) => l);
    // Check if English grammar clearly dominates (e.g. "how do I...")
    let enHits = 0;
    for (const tok of tokens) {
      if (ENGLISH_GRAMMAR_WORDS.has(tok)) enHits += 1;
    }
    if (enHits >= 3) return 'en';
    if (tied.includes(safeFallback)) return safeFallback;
    return tied[0];
  }

  // 5. Check English grammar signals
  let enHits = 0;
  for (const tok of tokens) {
    if (ENGLISH_GRAMMAR_WORDS.has(tok)) enHits += 1;
  }
  if (enHits >= 1) {
    return 'en';
  }

  return safeFallback;
}

/**
 * Determine whether a message is purely asking about dish properties/allergens
 * rather than declaring personal dietary preferences.
 */
function isAttributeQuestion(text) {
  const lower = String(text || '').toLowerCase();
  return (
    /\b(?:does\s+(?:it|this|that|\w+)\s+(?:have|contain)|is\s+(?:it|this|that|\w+)\s+(?:spicy|vegan|vegetarian|jain|made|gluten|dairy)|has\s+(?:peanuts|dairy|cashews|gluten|onion|garlic|nuts)|any\s+(?:peanuts|allergens|nuts|dairy)|what\s+allergens|contains\s+(?:peanuts|nuts|dairy|cashews|gluten))\b/i.test(
      lower
    ) ||
    /(?:इसमें|क्या\s+इसमें|ಇದರಲ್ಲಿ|இதில்|దీనిలో).*(?:है|ಇದೆಯಾ|ಇದೆ|இருக்கா|ఉందా)/i.test(text)
  );
}

/**
 * Extract and merge dietary preferences from a user utterance.
 * Returns { prefs, changed, resetRequested, conflictsCleared }.
 */
export function extractDietaryPreferences(text, existingPrefs = {}) {
  const base = normalizeDietaryPrefs(existingPrefs);
  const next = normalizeDietaryPrefs(base);
  const raw = String(text ?? '');
  const lower = raw.toLowerCase();

  let changed = false;
  let resetRequested = false;
  let detectedAny = false;

  // Explicit dietary reset
  if (
    /\b(?:clear|reset|remove)\s+(?:all\s+)?(?:dietary|preferences|restrictions|allergies)\b|\bno\s+dietary\s+restrictions\b|\beat\s+everything\b/i.test(
      lower
    )
  ) {
    resetRequested = true;
    detectedAny = true;
    return {
      prefs: normalizeDietaryPrefs({}),
      changed: true,
      resetRequested: true,
      detectedAny: true,
    };
  }

  // Allow switching off vegetarian if user explicitly says "not vegetarian" / "actually non-veg"
  if (/\b(?:not\s+vegetarian|non[\s-]?veg\s+is\s+fine|eat\s+non[\s-]?veg|switch\s+to\s+non[\s-]?veg)\b/i.test(lower)) {
    detectedAny = true;
    if (next.vegetarian) {
      next.vegetarian = false;
      changed = true;
    }
  }

  const questionOnly = isAttributeQuestion(raw);
  const hasNonVeg = /\b(?:non[\s-]?veg(?:etarian)?|chicken|meat|मांसाहारी|ಮಾಂಸಾಹಾರಿ|ಅಲ್ಲದ\s*ಸಸ್ಯಾಹಾರಿ|அசைவம்|మాంసాహారి)\b/i.test(
    lower
  );

  if (!questionOnly) {
    // Vegetarian
    if (
      !hasNonVeg &&
      (/\b(?:vegetarian|pure\s+veg|veg\s+only|only\s+veg|i\s+am\s+veg|im\s+veg|i'm\s+veg|veg\s+meal|veg\s+meals|veg\s+food|veg\s+breakfast|veg\s+dish|veg\s+dishes|shakahari)\b/i.test(
        lower
      ) ||
        /(?:शाकाहारी|वेज|ಸಸ್ಯಾಹಾರಿ|ವೆಜ್|சைவம்|வெஜ்|శాకాహారి|వెజ్)/.test(raw))
    ) {
      detectedAny = true;
      if (!next.vegetarian) {
        next.vegetarian = true;
        changed = true;
      }
    }

    // Vegan
    if (
      /\b(?:vegan|plant[\s-]?based)\b/i.test(lower) ||
      /(?:वीगन|ವೀಗನ್|வீகன்|వీగన్)/.test(raw)
    ) {
      detectedAny = true;
      if (!next.vegan) {
        next.vegan = true;
        changed = true;
      }
      if (!next.vegetarian) {
        next.vegetarian = true;
        changed = true;
      }
    }

    // Jain
    if (/\bjain\b/i.test(lower) || /(?:जैन|ಜೈನ್|ஜெயின்|జైన్)/.test(raw)) {
      detectedAny = true;
      if (!next.jain) {
        next.jain = true;
        changed = true;
      }
      if (!next.noOnionGarlic) {
        next.noOnionGarlic = true;
        changed = true;
      }
      if (!next.vegetarian) {
        next.vegetarian = true;
        changed = true;
      }
    }

    // No onion / no garlic
    if (
      /\b(?:no\s+onion|no\s+garlic|without\s+onion|without\s+garlic|onion[\s/-]+garlic\s+free|no\s+onion[\s/&]+garlic|bina\s+pya?az|bina\s+lahsun|bina\s+lehsun|eerulli\s+illade|bellulli\s+illade|vengayam\s+illama|poondu\s+illama|ullipaya\s+lekunda|vellulli\s+lekunda)\b/i.test(
        lower
      ) ||
      /(?:बिना\s+प्याज|बिना\s+लहसुन|प्याज\s+लहसुन\s+बिना|ಈರುಳ್ಳಿ\s+ಇಲ್ಲದೆ|ಬೆಳ್ಳುಳ್ಳಿ\s+ಇಲ್ಲದೆ|ಈರುಳ್ಳಿ\s+ಬೆಳ್ಳುಳ್ಳಿ\s+ಬೇಡ|வெங்காயம்\s+பூண்டு\s+இல்லாமல்|வெங்காயம்\s+வேண்டாம்|ఉల్లిపాయ\s+లేకుండా|వెల్లుల్లి\s+లేకుండా)/.test(
        raw
      )
    ) {
      detectedAny = true;
      if (!next.noOnionGarlic) {
        next.noOnionGarlic = true;
        changed = true;
      }
    }

    // Allergies
    const hasAllergyContext =
      /\b(?:allergic|allergy|allergies|intolerant|avoid|no|without|free|bina|nahi|mat|beda|illade|vendaam|illama|vaddu|lekunda)\b/i.test(
        lower
      ) ||
      /(?:एलर्जी|बिना|नहीं|मत|ಅಲರ್ಜಿ|ಬೇಡ|ಇಲ್ಲದೆ|அலர்ஜி|வேண்டாம்|இல்லாமல்|అలర్జీ|వద్దు|లేకుండా)/.test(
        raw
      );

    if (hasAllergyContext) {
      const allergiesSet = new Set(next.allergies || []);
      for (const entry of ALLERGEN_KEYWORDS) {
        for (const term of entry.terms) {
          const isAscii = /^[a-z0-9\s-]+$/i.test(term);
          const matched = isAscii
            ? new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(lower)
            : raw.includes(term);
          if (matched) {
            // Avoid catching "no onion" or "without garlic" or "ghee roast" dish name as allergy unless paired with allergy/avoid/without
            if (entry.key === 'dairy' && /ghee\s+roast/i.test(lower) && !/\b(?:allergic|allergy|no\s+dairy|without\s+dairy|dairy[\s-]free|lactose|avoid\s+dairy|no\s+ghee|without\s+ghee|no\s+milk)\b/i.test(lower)) {
              continue;
            }
            if (entry.key === 'dairy' && /badam\s+milk/i.test(lower) && !/\b(?:allergic|allergy|no\s+dairy|dairy[\s-]free|lactose|no\s+milk|without\s+milk)\b/i.test(lower)) {
              continue;
            }
            if (entry.key === 'almonds' && /badam\s+milk/i.test(lower) && !/\b(?:allergic|allergy|no\s+almond|without\s+almond|no\s+badam)\b/i.test(lower)) {
              continue;
            }
            detectedAny = true;
            if (!allergiesSet.has(entry.key)) {
              allergiesSet.add(entry.key);
              changed = true;
            }
          }
        }
      }
      next.allergies = [...allergiesSet];
    }
  }

  return {
    prefs: normalizeDietaryPrefs(next),
    changed,
    resetRequested,
    detectedAny,
  };
}

export function isExplicitConfirmationUtterance(text) {
  const raw = String(text ?? '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return false;
  if (isCancellationUtterance(raw)) return false;

  return (
    /^(?:yes|yeah|yep|yup|confirm|confirmed|sure|ok|okay|go\s+ahead|proceed|send\s+it|place\s+it|place\s+(?:the\s+|my\s+)?order|do\s+it|please\s+do|yes\s+please|sounds\s+good|looks\s+good|all\s+good|perfect|go\s+for\s+it|haan|han|haanji|hanji|ji|bilkul|theek\s+hai|thik\s+hai|pakka|order\s+karo|order\s+kar\s+do|order\s+kardo|confirm\s+karo|bhejo|houdu|howdu|sari|seri|maadi|order\s+maadi|confirm\s+maadi|kalisi|aama|aamaam|aamam|pannunga|order\s+pannunga|confirm\s+pannunga|anuppunga|avunu|aunu|avunandi|sare|cheyyandi|order\s+cheyyandi|confirm\s+cheyyandi|pampandi)[!.\s]*$/i.test(
      lower
    ) ||
    /\b(?:yes|confirm|confirmed|go\s+ahead|proceed|send\s+it|sounds\s+good|looks\s+good|all\s+good|go\s+for\s+it|place\s+(?:the\s+|my\s+)?order|send\s+to\s+kitchen|haan|haanji|order\s+karo|order\s+kar\s+do|confirm\s+karo|houdu|howdu|order\s+maadi|aama|aamaam|order\s+pannunga|avunu|avunandi|order\s+cheyyandi)\b/i.test(
      lower
    ) ||
    /(?:हाँ|हां|जी|ठीक\s+है|ऑर्डर\s+करो|कन्फर्म\s+करो|ಹೌದು|ಸರಿ|ಆರ್ಡರ್\s+ಮಾಡಿ|ಕನ್ಫರ್ಮ್\s+ಮಾಡಿ|ஆம்|ஆமாம்|ஆர்டர்\s+பண்ணுங்க|அனுப்புங்க|అవును|సరే|ఆర్డర్\s+చేయండి)/.test(
      raw
    )
  );
}

export function isCancellationUtterance(text) {
  const raw = String(text ?? '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return false;
  if (/^(?:no|nahi|nahin)\s+(?:onion|garlic|peanut|peanuts|dairy|milk|gluten|cashew|cashews|nut|nuts|spice)\b/i.test(lower)) {
    return false;
  }
  return (
    /^(?:no|nope|nah|cancel|stop|wait|hold\s+on|don'?t|do\s+not|nahi|nahin|mat\s+karo|ruko|cancel\s+karo|beda|vendaam|vendam|vaddu|oddhu)(?:[\s,!.]|$)/i.test(
      lower
    ) ||
    /\b(?:cancel|never\s+mind|not\s+now|wait\s+a\s+(?:minute|sec|second)|hold\s+on|don'?t\s+(?:place|order|send|confirm)|do\s+not\s+(?:place|order|send|confirm)|mat\s+karo|cancel\s+karo|order\s+beda|order\s+vendaam|order\s+vaddu)\b/i.test(
      lower
    ) ||
    /(?:नहीं|मत\s+करो|कैंसल|रुकिए|ಬೇಡ|ಬೇಡಾ|ನಿಲ್ಲಿಸಿ|ರದ್ದು|வேண்டாம்|நிறுத்து|రద్దు|వద్దు|ఆపండి)/.test(
      raw
    )
  );
}

/**
 * Format a dish name with regional script + English transliteration.
 */
export function formatDishDisplay(dish, lang = 'en') {
  if (!dish) return '';
  const enName = dish.transliteration || dish.name?.en || dish.id;
  if (lang === 'en') {
    const knName = dish.name?.kn;
    return knName ? `${enName} (${knName})` : enName;
  }
  const regional = getDishDisplayName(dish, lang);
  if (regional && regional !== enName) {
    return `${regional} (${enName})`;
  }
  return enName;
}

function formatDishListForReply(dishes, lang, maxItems = 3) {
  return dishes
    .slice(0, maxItems)
    .map((d) => `${formatDishDisplay(d, lang)} (₹${d.price})`)
    .join(', ');
}

function buildDishSearchPatterns() {
  const menu = getEffectiveMenu({ includeUnavailable: true });
  const patterns = [];
  for (const dish of menu) {
    const forms = new Set([
      dish.id,
      dish.id.replace(/-/g, ' '),
      dish.transliteration,
      dish.name?.en,
      ...Object.values(dish.name || {}),
      ...(dish.aliases || []),
    ]);
    // Add common pluralizations
    for (const f of [...forms]) {
      const fl = String(f || '').toLowerCase();
      if (fl.endsWith('dosa') || fl.endsWith('vada') || fl.endsWith('idli') || fl.endsWith('roti') || fl.endsWith('rotti') || fl.endsWith('coffee')) {
        forms.add(`${f}s`);
      }
      if (fl.endsWith('dose')) {
        forms.add(`${f}s`);
      }
    }
    for (const form of forms) {
      const clean = String(form ?? '').trim();
      if (!clean || clean.length < 3) continue;
      patterns.push({
        dish,
        term: clean,
        termLower: clean.toLowerCase(),
        isAscii: /^[a-z0-9\s-]+$/i.test(clean),
      });
    }
  }
  patterns.sort((a, b) => b.term.length - a.term.length);
  return patterns;
}

function findDishesInText(text) {
  const raw = String(text ?? '');
  const lower = raw.toLowerCase();
  const patterns = buildDishSearchPatterns();
  const found = [];
  const occupiedRanges = [];

  for (const p of patterns) {
    let idx = -1;
    let matchLen = p.term.length;
    if (p.isAscii) {
      const re = new RegExp(`\\b${escapeRegex(p.termLower)}\\b`, 'i');
      const m = re.exec(lower);
      if (m) {
        idx = m.index;
        matchLen = m[0].length;
      }
    } else {
      idx = raw.indexOf(p.term);
    }
    if (idx === -1) continue;
    const end = idx + matchLen;
    const overlaps = occupiedRanges.some(([s, e]) => idx < e && end > s);
    if (overlaps) continue;
    if (!found.some((item) => item.dish.id === p.dish.id)) {
      found.push({ dish: p.dish, index: idx, matchedText: raw.slice(idx, end) });
    }
    occupiedRanges.push([idx, end]);
  }

  found.sort((a, b) => a.index - b.index);
  return found;
}

function extractQuantityFromClause(clause) {
  const raw = String(clause ?? '');
  const lower = raw.toLowerCase();

  // Check digit quantity that isn't a price (not preceded by under/below/rs/₹ or followed by rupaye/olage/kulla/lopala)
  const sanitizedForPrice = lower
    .replace(/(?:under|below|less\s+than|within|upto|up\s+to|max|rs\.?|₹)\s*\d+/gi, ' ')
    .replace(/\d+\s*(?:rupaye|rupaiye|rupees|rupayi|rooba|ruba|rupayalu|olage|kulla|kulle|lopala|lopal|ke\s+andar|se\s+kam|रुपये|ರೂಪಾಯಿ|ரூபாய்|రూపాయలు)/gi, ' ');

  const digitMatch = sanitizedForPrice.match(/\b(\d{1,2})\b/);
  if (digitMatch) {
    const val = Number(digitMatch[1]);
    if (val >= 0 && val <= 50) return val;
  }

  // Check number words carefully (avoiding English "do" verb in "do you have")
  const tokens = tokenizeLatin(sanitizedForPrice);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'do') {
      const next = tokens[i + 1] || '';
      if (!['you', 'we', 'they', 'i', 'not', 'it'].includes(next) && next) {
        return 2;
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, tok)) {
      return NUMBER_WORDS[tok];
    }
  }

  // Check native script numbers
  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    if (!/^[a-z]+$/.test(word) && raw.includes(word)) {
      return num;
    }
  }

  return null;
}

function extractLastDiscussedDishId(session) {
  const history = session?.history || [];
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (entry?.meta?.dishId) return entry.meta.dishId;
    if (Array.isArray(entry?.meta?.dishIds) && entry.meta.dishIds.length > 0) {
      return entry.meta.dishIds[0];
    }
    if (Array.isArray(entry?.meta?.recommendedDishIds) && entry.meta.recommendedDishIds.length === 1) {
      return entry.meta.recommendedDishIds[0];
    }
    const matches = findDishesInText(entry?.text || '');
    if (matches.length > 0) return matches[0].dish.id;
  }
  return null;
}

function extractMaxPrice(text) {
  const raw = String(text ?? '');
  const patterns = [
    /(?:under|below|less\s+than|cheaper\s+than|within|upto|up\s+to|max(?:imum)?)\s*(?:rs\.?|inr|₹)?\s*(\d+)/i,
    /(?:rs\.?|₹)\s*(\d+)\s*(?:or\s+less|and\s+under|under|below|ke\s+andar|se\s+kam|tak|olage|kulla|kulle|lopala|lopal)/i,
    /(\d+)\s*(?:rupaye|rupaiye|rupees|rupayi|rupai|rooba|ruba|rupayalu|रुपये|ರೂಪಾಯಿ|ரூபாய்|రూపాయలు)?\s*(?:ke\s+andar|se\s+kam|tak|olage|olagade|kinta\s+kadime|kulla|kulle|ku\s+kuraiva|lopala|lopal|kante\s+takkuva|के\s+अंदर|से\s+कम|ಒಳಗೆ|உள்ள|கீழ்|లోపల|కంటే\s+తక్కువ)/i,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function extractCategory(text) {
  const raw = String(text ?? '');
  const lower = raw.toLowerCase();
  for (const entry of CATEGORY_PATTERNS) {
    for (const term of entry.terms) {
      const isAscii = /^[a-z0-9\s-]+$/i.test(term);
      const hit = isAscii
        ? new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(lower)
        : raw.includes(term);
      if (hit) return entry.category;
    }
  }
  return null;
}

function extractMaxSpice(text) {
  const raw = String(text ?? '');
  const lower = raw.toLowerCase();
  if (
    /\b(?:not\s+(?:too\s+)?spicy|mild|less\s+spicy|low\s+spice|no\s+spice|kam\s+teekha|kam\s+mirchi|kadime\s+khara|kaaram\s+kammi|kaaram\s+takkuva)\b/i.test(
      lower
    ) ||
    /(?:कम\s+तीखा|हल्का|ಕಡಿಮೆ\s+ಖಾರ|ಕಾರ\s+ಕಡಿಮೆ|காரம்\s+கம்மி|కారం\s+తక్కువ)/.test(raw)
  ) {
    return 2;
  }
  return null;
}

function extractQueryDiet(text) {
  const raw = String(text ?? '');
  const lower = raw.toLowerCase();
  if (
    /\b(?:non[\s-]?veg(?:etarian)?|chicken|meat|masalahari)\b/i.test(lower) ||
    /(?:मांसाहारी|ಮಾಂಸಾಹಾರಿ|ಅಲ್ಲದ\s*ಸಸ್ಯಾಹಾರಿ|அசைவம்|మాంసాహారి)/.test(raw)
  ) {
    return 'non-veg';
  }
  if (
    /\b(?:veg|vegetarian|shakahari)\b/i.test(lower) ||
    /(?:शाकाहारी|वेज|ಸಸ್ಯಾಹಾರಿ|ವೆಜ್|சைவம்|வெஜ்|శాకాహారి|వెజ్)/.test(raw)
  ) {
    return 'veg';
  }
  return null;
}

function looksLikeUnknownDishCandidate(text) {
  const raw = String(text ?? '').trim();
  const lower = raw.toLowerCase();
  const patterns = [
    /(?:what\s+is|tell\s+me\s+about|do\s+you\s+have|got\s+any|have\s+any|is\s+there|can\s+i\s+(?:get|have|order)|i\s+want\s+to\s+order|i\s+want|i'd\s+like|add|order|give\s+me)\s+([a-z\u0900-\u0CFF\s'-]{2,40})/i,
    /([a-z\u0900-\u0CFF\s'-]{2,35})\s+(?:milega|hai\s+kya|ideya|idya|irukka|undaa|unda|chahiye|beku|venum|kavali|add\s+karo|batao)/i,
  ];

  const genericWords = new Set([
    'a', 'an', 'the', 'some', 'any', 'something', 'anything', 'it', 'this', 'that', 'one', 'two', 'three',
    'veg', 'vegetarian', 'non-veg', 'non veg', 'vegan', 'jain', 'spicy', 'mild', 'sweet', 'hot', 'cold',
    'meal', 'meals', 'breakfast', 'tiffin', 'snack', 'snacks', 'dessert', 'desserts', 'beverage', 'beverages',
    'drink', 'drinks', 'food', 'dish', 'dishes', 'item', 'items', 'menu', 'option', 'options', 'recommendation', 'recommendations',
    'order', 'my order', 'the order', 'cart', 'my cart', 'waiter', 'water', 'bill', 'check', 'help', 'details',
    'good', 'best', 'popular', 'special', 'specials', 'today', 'under', 'below', 'less', 'more', 'please',
    'karnataka', 'south', 'indian', 'free', 'friendly', 'healthy', 'light', 'heavy', 'quick',
  ]);

  for (const re of patterns) {
    const m = raw.match(re);
    if (!m) continue;
    let candidate = m[1]
      .replace(/\b(?:please|under|below|less|with|without|for|from|in|on|at|to|me|us|my|our|available|on\s+the\s+menu|on\s+menu|in\s+menu)\b.*$/i, '')
      .replace(/[?!.,]+$/g, '')
      .trim();
    if (!candidate || candidate.length < 3) continue;
    const candLower = candidate.toLowerCase();
    if (genericWords.has(candLower)) continue;
    // Strip leading determiner or number
    candidate = candidate.replace(/^(?:a|an|the|some|one|two|three|ek|ondu|oru|oka)\s+/i, '').trim();
    if (!candidate) continue;
    const words = candidate.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.every((w) => genericWords.has(w))) continue;
    if (/^\d+$/.test(candidate)) continue;
    // Verify it doesn't resolve to a known dish or category
    if (extractCategory(candidate)) continue;
    if (!resolveDish(candidate).dish) {
      return candidate;
    }
  }
  return null;
}

function splitCartClauses(text) {
  // Temporarily protect "onion and garlic" or similar non-cart conjunctions
  const protectedText = String(text ?? '')
    .replace(/\bonion\s+and\s+garlic\b/gi, 'onion_and_garlic')
    .replace(/\bpeanuts\s+and\s+cashews\b/gi, 'peanuts_and_cashews');

  const parts = protectedText
    .split(/\s*(?:,|;|\band\b|\baur\b|\bmattu\b|\bmatrum\b|\bmariyu\b|\bthen\b|\bplus\b|&|और|ಮತ್ತು|மற்றும்|మరియు)\s*/i)
    .map((s) => s.replace(/onion_and_garlic/g, 'onion and garlic').replace(/peanuts_and_cashews/g, 'peanuts and cashews').trim())
    .filter(Boolean);

  return parts;
}

function detectClauseAction(clause, defaultAction = null) {
  const raw = String(clause ?? '');
  const lower = raw.toLowerCase();

  if (
    /\b(?:remove|delete|drop|take\s+off|take\s+out|minus|hatao|hatado|nikalo|kam\s+karo|tegi|tegeyiri|edunga|neekunga|teeyandi|teeseyandi)\b/i.test(
      lower
    ) ||
    /(?:हटाओ|निकालो|ತೆಗೆಯಿರಿ|நீக்கு|తీసేయండి)/.test(raw)
  ) {
    return 'remove';
  }
  if (
    /\b(?:update|change|set|modify|make\s+it|make|badlo|maathunga|marchandi)\b/i.test(lower) ||
    /(?:बदलो|ಬದಲಿಸಿ|மாற்று|మార్చండి)/.test(raw)
  ) {
    return 'update';
  }
  if (
    /\b(?:add|order|want|give|get|bring|take|have|need|include|put|jodo|daalo|dalo|chahiye|lagao|haaki|haki|kodi|kodri|beku|podunga|kudunga|venum|vendum|veyyandi|ivvandi|kavali|kaavali)\b/i.test(
      lower
    ) ||
    /(?:जोड़ो|डालो|चाहिए|लाओ|ಹಾಕಿ|ಕೊಡಿ|ಬೇಕು|கொடுங்க|வேண்டும்|ఇవ్వండి|కావాలి)/.test(raw)
  ) {
    return 'add';
  }
  return defaultAction;
}

// Localized reply templates for concise 2-3 sentence conversational responses
function localizedText(lang, templates, vars = {}) {
  const template = templates[lang] || templates.en;
  return typeof template === 'function' ? template(vars) : template;
}

function formatCartItemsSummary(cart, lang) {
  return (cart.items || [])
    .map((item) => {
      const dish = getDishDetails(item.dishId);
      const label = dish ? formatDishDisplay(dish, lang) : item.transliteration;
      return `${item.quantity}x ${label} (₹${item.lineTotal})`;
    })
    .join(', ');
}

function localizeSpiceDescription(level, lang) {
  const lvl = Number(level) || 1;
  const map = {
    en: lvl <= 1 ? 'mild (not spicy, level 1/5)' : lvl === 2 ? 'mild-medium (level 2/5)' : lvl === 3 ? 'medium spicy (level 3/5)' : 'spicy (level 4/5)',
    hi: lvl <= 1 ? 'बिल्कुल हल्का (तीखा नहीं, 1/5)' : lvl === 2 ? 'हल्का तीखा (2/5)' : lvl === 3 ? 'मध्यम तीखा (3/5)' : 'अच्छा तीखा (4/5)',
    kn: lvl <= 1 ? 'ಸೌಮ್ಯ (ಖಾರವಿಲ್ಲ, 1/5)' : lvl === 2 ? 'ಸ್ವಲ್ಪ ಖಾರ (2/5)' : lvl === 3 ? 'ಮಧ್ಯಮ ಖಾರ (3/5)' : 'ಚೆನ್ನಾಗಿ ಖಾರ (4/5)',
    ta: lvl <= 1 ? 'மிகக் குறைந்த காரம் (1/5)' : lvl === 2 ? 'மிதமான காரம் (2/5)' : lvl === 3 ? 'நடுத்தர காரம் (3/5)' : 'அதிக காரம் (4/5)',
    te: lvl <= 1 ? 'చాలా తక్కువ కారం (1/5)' : lvl === 2 ? 'స్వల్ప కారం (2/5)' : lvl === 3 ? 'మధ్యస్థ కారం (3/5)' : 'బాగా కారం (4/5)',
  };
  return map[lang] || map.en;
}

function buildDishDetailsReply(dish, userText, lang, dietaryPrefs = {}) {
  const lower = String(userText || '').toLowerCase();
  const label = formatDishDisplay(dish, lang);
  const spiceText = localizeSpiceDescription(dish.spiceLevel, lang);
  const allergens = dish.allergens || [];
  const ingredientsText = (dish.ingredients || []).slice(0, 6).join(', ');

  if (!dish.available) {
    const alts = findSimilarAvailableDishes(dish, { dietaryPrefs, limit: 3 });
    const altNames = formatDishListForReply(alts, lang, 3);
    return {
      reply: localizedText(lang, {
        en: () => `I'm sorry, ${label} (₹${dish.price}) is currently sold out. Instead, you can try ${altNames}.`,
        hi: () => `माफ़ कीजिए, ${label} (₹${dish.price}) अभी उपलब्ध नहीं है (सोल्ड आउट है)। इसकी जगह आप ${altNames} आज़मा सकते हैं।`,
        kn: () => `ಕ್ಷಮಿಸಿ, ${label} (₹${dish.price}) ಸದ್ಯಕ್ಕೆ ಮುಗಿದಿದೆ (ಸೋಲ್ಡ್ ಔಟ್). ಬದಲಾಗಿ ನೀವು ${altNames} ಪ್ರಯತ್ನಿಸಬಹುದು.`,
        ta: () => `மன்னிக்கவும், ${label} (₹${dish.price}) தற்போது விற்றுத் தீர்ந்துவிட்டது. அதற்கு பதிலாக ${altNames} முயற்சிக்கலாம்.`,
        te: () => `క్షమించండి, ${label} (₹${dish.price}) ప్రస్తుతం అయిపోయింది. బదులుగా మీరు ${altNames} ప్రయత్నించవచ్చు.`,
      }),
      recommendedDishes: alts,
    };
  }

  // Specific allergen check (e.g. "Does it have peanuts?")
  let queriedAllergen = null;
  for (const entry of ALLERGEN_KEYWORDS) {
    if (entry.terms.some((t) => lower.includes(t) || userText.includes(t))) {
      queriedAllergen = entry.key;
      break;
    }
  }
  if (queriedAllergen) {
    const hasIt =
      queriedAllergen === 'nuts'
        ? allergens.some((a) => ['peanuts', 'cashews', 'almonds', 'pistachios'].includes(a))
        : allergens.includes(queriedAllergen);
    const allergenListStr = allergens.length > 0 ? allergens.join(', ') : 'none';
    if (hasIt) {
      return {
        reply: localizedText(lang, {
          en: () => `Yes, ${label} contains ${queriedAllergen}. Full listed allergens: ${allergenListStr}, and it costs ₹${dish.price}.`,
          hi: () => `हाँ, ${label} में ${queriedAllergen} है। इसमें मौजूद एलर्जन: ${allergenListStr}, और इसकी कीमत ₹${dish.price} है।`,
          kn: () => `ಹೌದು, ${label} ನಲ್ಲಿ ${queriedAllergen} ಇದೆ. ಇದರಲ್ಲಿರುವ ಅಲರ್ಜಿ ಅಂಶಗಳು: ${allergenListStr}, ಮತ್ತು ಬೆಲೆ ₹${dish.price}.`,
          ta: () => `ஆம், ${label} இல் ${queriedAllergen} உள்ளது. இதில் உள்ள ஒவ்வாமை பொருட்கள்: ${allergenListStr}, விலை ₹${dish.price}.`,
          te: () => `అవును, ${label} లో ${queriedAllergen} ఉంది. ఇందులో ఉన్న అలెర్జీ కారకాలు: ${allergenListStr}, మరియు ధర ₹${dish.price}.`,
        }),
        recommendedDishes: [dish],
      };
    }
    return {
      reply: localizedText(lang, {
        en: () => `No, ${label} does not contain ${queriedAllergen}. Its listed allergens are ${allergenListStr}, and it costs ₹${dish.price}.`,
        hi: () => `नहीं, ${label} में ${queriedAllergen} नहीं है। इसमें मौजूद एलर्जन: ${allergenListStr}, और इसकी कीमत ₹${dish.price} है।`,
        kn: () => `ಇಲ್ಲ, ${label} ನಲ್ಲಿ ${queriedAllergen} ಇಲ್ಲ. ಇದರಲ್ಲಿರುವ ಅಲರ್ಜಿ ಅಂಶಗಳು: ${allergenListStr}, ಮತ್ತು ಬೆಲೆ ₹${dish.price}.`,
        ta: () => `இல்லை, ${label} இல் ${queriedAllergen} இல்லை. இதில் உள்ள ஒவ்வாமை பொருட்கள்: ${allergenListStr}, விலை ₹${dish.price}.`,
        te: () => `లేదు, ${label} లో ${queriedAllergen} లేదు. ఇందులో ఉన్న అలెర్జీ కారకాలు: ${allergenListStr}, మరియు ధర ₹${dish.price}.`,
      }),
      recommendedDishes: [dish],
    };
  }

  // Specific dietary flag questions (vegan / jain / onion-garlic)
  if (/\b(?:vegan|jain|onion|garlic)\b/i.test(lower)) {
    return {
      reply: localizedText(lang, {
        en: () => `${label} (₹${dish.price}) is ${dish.diet === 'veg' ? 'vegetarian' : 'non-vegetarian'}, ${dish.isVegan ? 'vegan' : 'not vegan'}, and ${dish.isJainFriendly ? 'Jain-friendly (no onion/garlic)' : 'contains onion/garlic'}. Would you like to add it to your cart?`,
        hi: () => `${label} (₹${dish.price}) ${dish.isVegan ? 'वीगन है' : 'वीगन नहीं है'} और ${dish.isJainFriendly ? 'जैन-फ्रेंडली (बिना प्याज-लहसुन) है' : 'इसमें प्याज-लहसुन है'}। क्या मैं इसे आपके कार्ट में जोड़ दूँ?`,
        kn: () => `${label} (₹${dish.price}) ${dish.isVegan ? 'ವೀಗನ್ ಆಗಿದೆ' : 'ವೀಗನ್ ಅಲ್ಲ'} ಮತ್ತು ${dish.isJainFriendly ? 'ಜೈನ್-ಸ್ನೇಹಿ (ಈರುಳ್ಳಿ-ಬೆಳ್ಳುಳ್ಳಿ ಇಲ್ಲ)' : 'ಈರುಳ್ಳಿ/ಬೆಳ್ಳುಳ್ಳಿ ಒಳಗೊಂಡಿದೆ'}. ಇದನ್ನು ನಿಮ್ಮ ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲೇ?`,
        ta: () => `${label} (₹${dish.price}) ${dish.isVegan ? 'வீகன் உணவு' : 'வீகன் இல்லை'} மற்றும் ${dish.isJainFriendly ? 'ஜெயின் உணவு (வெங்காயம்/பூண்டு இல்லை)' : 'வெங்காயம்/பூண்டு உள்ளது'}. கார்ட்டில் சேர்க்கட்டுமா?`,
        te: () => `${label} (₹${dish.price}) ${dish.isVegan ? 'వీగన్ వంటకం' : 'వీగన్ కాదు'} మరియు ${dish.isJainFriendly ? 'జైన్ అనుకూలం (ఉల్లి/వెల్లుల్లి లేదు)' : 'ఉల్లి/వెల్లుల్లి ఉంది'}. దీన్ని మీ కార్ట్‌లో చేర్చమంటారా?`,
      }),
      recommendedDishes: [dish],
    };
  }

  // Availability check (when dish IS available)
  if (
    /\b(?:available|availability|milega|mil\s+jayega|hai\s+kya|ideya|idya|idheya|irukka|iruka|undaa|unda)\b/i.test(
      lower
    ) ||
    /(?:उपलब्ध|मिलेगा|ಇದೆಯಾ|ಸಿಗುತ್ತದೆಯೇ|இருக்கா|கிடைக்குமா|ఉందా|దొరుకుతుందా)/.test(userText)
  ) {
    return {
      reply: localizedText(lang, {
        en: () => `Yes, ${label} is available right now for ₹${dish.price} (ready in ~${dish.prepTimeMins} mins). Would you like me to add it to your cart?`,
        hi: () => `जी हाँ, ${label} अभी ₹${dish.price} में उपलब्ध है (लगभग ${dish.prepTimeMins} मिनट में तैयार)। क्या मैं इसे आपके कार्ट में जोड़ दूँ?`,
        kn: () => `ಹೌದು, ${label} ಈಗ ₹${dish.price} ಬೆಲೆಯಲ್ಲಿ ಲಭ್ಯವಿದೆ (ಸುಮಾರು ${dish.prepTimeMins} ನಿಮಿಷಗಳಲ್ಲಿ ಸಿದ್ಧ). ಇದನ್ನು ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲೇ?`,
        ta: () => `ஆம், ${label} இப்போது ₹${dish.price}-க்கு கிடைக்கிறது (சுமார் ${dish.prepTimeMins} நிமிடங்களில் தயாராகும்). கார்ட்டில் சேர்க்கட்டுமா?`,
        te: () => `అవును, ${label} ప్రస్తుతం ₹${dish.price}కు అందుబాటులో ఉంది (సుమారు ${dish.prepTimeMins} నిమిషాల్లో సిద్ధమవుతుంది). దీన్ని కార్ట్‌లో చేర్చమంటారా?`,
      }),
      recommendedDishes: [dish],
    };
  }

  // Price check
  if (/\b(?:price|cost|how\s+much|kitna|kitne|eshtu|evvalavu|evlo|entha)\b/i.test(lower)) {
    return {
      reply: localizedText(lang, {
        en: () => `${label} costs ₹${dish.price} and takes about ${dish.prepTimeMins} minutes to prepare. Would you like to add it to your order?`,
        hi: () => `${label} की कीमत ₹${dish.price} है और इसे बनने में लगभग ${dish.prepTimeMins} मिनट लगते हैं। क्या मैं इसे कार्ट में जोड़ दूँ?`,
        kn: () => `${label} ಬೆಲೆ ₹${dish.price} ಮತ್ತು ತಯಾರಿಸಲು ಸುಮಾರು ${dish.prepTimeMins} ನಿಮಿಷಗಳು ಬೇಕಾಗುತ್ತದೆ. ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲೇ?`,
        ta: () => `${label} விலை ₹${dish.price} மற்றும் தயாராக சுமார் ${dish.prepTimeMins} நிமிடங்கள் ஆகும். கார்ட்டில் சேர்க்கட்டுமா?`,
        te: () => `${label} ధర ₹${dish.price} మరియు తయారు కావడానికి సుమారు ${dish.prepTimeMins} నిమిషాలు పడుతుంది. కార్ట్‌లో చేర్చమంటారా?`,
      }),
      recommendedDishes: [dish],
    };
  }

  // Ingredients / allergens / general description + spice Q&A
  const allergenNote = allergens.length > 0 ? allergens.join(', ') : 'none';
  return {
    reply: localizedText(lang, {
      en: () => `${label} (₹${dish.price}) — ${dish.description} It is ${spiceText}, made with ${ingredientsText}, and listed allergens: ${allergenNote}.`,
      hi: () => `${label} (₹${dish.price}) — ${dish.description} यह ${spiceText} है; मुख्य सामग्री: ${ingredientsText}, और एलर्जन: ${allergenNote}।`,
      kn: () => `${label} (₹${dish.price}) — ${dish.description} ಇದು ${spiceText} ಆಗಿದ್ದು, ಮುಖ್ಯ ಪದಾರ್ಥಗಳು: ${ingredientsText}; ಅಲರ್ಜಿ ಅಂಶಗಳು: ${allergenNote}.`,
      ta: () => `${label} (₹${dish.price}) — ${dish.description} இது ${spiceText}; முக்கிய பொருட்கள்: ${ingredientsText}, ஒவ்வாமை: ${allergenNote}.`,
      te: () => `${label} (₹${dish.price}) — ${dish.description} ఇది ${spiceText}; ప్రధాన పదార్థాలు: ${ingredientsText}, అలెర్జీ కారకాలు: ${allergenNote}.`,
    }),
    recommendedDishes: [dish],
  };
}

function buildGreetingReply(lang) {
  return localizedText(lang, {
    en: "Welcome to Namma Mane Tiffins! You can ask me for dish recommendations by budget or spice level, check ingredients and allergens, or tell me what to add to your cart.",
    hi: "नम्मा मने टिफ़िन्स में आपका स्वागत है! आप मुझसे बजट या स्वाद के अनुसार डिश पूछ सकते हैं, सामग्री या एलर्जी की जानकारी ले सकते हैं, या सीधे ऑर्डर में आइटम जोड़ सकते हैं।",
    kn: "ನಮ್ಮ ಮನೆ ಟಿಫಿನ್ಸ್‌ಗೆ ಸುಸ್ವಾಗತ! ನೀವು ಬಜೆಟ್ ಅಥವಾ ಖಾರದ ಆಧಾರದ ಮೇಲೆ ಖಾದ್ಯಗಳನ್ನು ಕೇಳಬಹುದು, ಪದಾರ್ಥಗಳ ಮಾಹಿತಿ ಪಡೆಯಬಹುದು, ಅಥವಾ ನಿಮ್ಮ ಆರ್ಡರ್‌ಗೆ ಸೇರಿಸಬಹುದು.",
    ta: "நம்ம மனே டிபன்ஸுக்கு நல்வரவு! உங்கள் பட்ஜெட் அல்லது சுவைக்கு ஏற்ப உணவுகளை கேட்கலாம், பொருட்களை அறியலாம், அல்லது கார்ட்டில் சேர்க்கச் சொல்லலாம்.",
    te: "నమ్మ మనే టిఫిన్స్‌కు స్వాగతం! మీరు బడ్జెట్ లేదా కారం ప్రకారం వంటకాలను అడగవచ్చు, పదార్థాలు తెలుసుకోవచ్చు, లేదా కార్ట్‌లో చేర్చమని చెప్పవచ్చు.",
  });
}

function buildDietarySavedReply(prefs, safeDishes, lang) {
  const tags = [];
  if (prefs.vegetarian) tags.push('Vegetarian');
  if (prefs.vegan) tags.push('Vegan');
  if (prefs.jain) tags.push('Jain');
  if (prefs.noOnionGarlic) tags.push('No Onion/Garlic');
  if (prefs.allergies?.length) tags.push(`No ${prefs.allergies.join('/')}`);
  const summary = tags.join(', ') || 'Cleared';
  const suggestions = safeDishes.length > 0 ? formatDishListForReply(safeDishes, lang, 3) : '';

  if (tags.length === 0) {
    return localizedText(lang, {
      en: "I've cleared your dietary preferences for this table. Let me know what kind of dish you'd like to explore!",
      hi: "मैंने आपकी डाइटरी प्राथमिकताएं हटा दी हैं। बताइए आप क्या खाना पसंद करेंगे?",
      kn: "ನಿಮ್ಮ ಆಹಾರ ಆದ್ಯತೆಗಳನ್ನು ತೆರವುಗೊಳಿಸಲಾಗಿದೆ. ನೀವು ಏನು ಸೇವಿಸಲು ಇಷ್ಟಪಡುತ್ತೀರಿ?",
      ta: "உங்கள் உணவு விருப்பங்களை நீக்கிவிட்டேன். இப்போது என்ன உணவு வேண்டும் என்று சொல்லுங்கள்!",
      te: "మీ ఆహార ప్రాధాన్యతలను క్లియర్ చేశాను. ఇప్పుడు ఏ వంటకం కావాలో చెప్పండి!",
    });
  }

  return localizedText(lang, {
    en: () => `Got it — I've saved your dietary preferences (${summary}) for this session.${suggestions ? ` Safe options include ${suggestions}.` : ''}`,
    hi: () => `ठीक है, मैंने आपकी डाइटरी प्राथमिकताएं (${summary}) सेव कर ली हैं।${suggestions ? ` आपके लिए सुरक्षित विकल्प हैं: ${suggestions}।` : ''}`,
    kn: () => `ಸರಿ, ನಿಮ್ಮ ಆಹಾರ ಆದ್ಯತೆಗಳನ್ನು (${summary}) ಉಳಿಸಿದ್ದೇನೆ.${suggestions ? ` ನಿಮಗೆ ಸೂಕ್ತವಾದ ಖಾದ್ಯಗಳು: ${suggestions}.` : ''}`,
    ta: () => `சரி, உங்கள் உணவு விருப்பங்களை (${summary}) சேமித்துவிட்டேன்.${suggestions ? ` உங்களுக்கான பாதுகாப்பான உணவுகள்: ${suggestions}.` : ''}`,
    te: () => `సరే, మీ ఆహార ప్రాధాన్యతలను (${summary}) సేవ్ చేశాను.${suggestions ? ` మీకు సరిపోయే వంటకాలు: ${suggestions}.` : ''}`,
  });
}

/**
 * Deterministic multilingual NLU + tool-grounded conversational generator.
 */
export function processFallbackTurn({ tableId, text, language, recordHistory = true } = {}) {
  const normalizedTableId = normalizeTableId(tableId);
  const inputText = String(text ?? '').trim();
  const prevSession = getSession(normalizedTableId);

  const fallbackLang =
    prevSession.history.length === 0 &&
    prevSession.language === 'en' &&
    language &&
    SUPPORTED_LANGUAGE_CODES.includes(language)
      ? language
      : prevSession.language;

  const detectedLang = detectLanguage(inputText, fallbackLang);
  if (detectedLang !== prevSession.language) {
    updateSession(normalizedTableId, { language: detectedLang });
  }

  // Extract & persist dietary preferences immediately across turns
  const dietaryExtract = extractDietaryPreferences(inputText, prevSession.dietaryPrefs);
  if (dietaryExtract.changed) {
    updateSession(normalizedTableId, { dietaryPrefs: dietaryExtract.prefs });
  }

  let currentSession = getSession(normalizedTableId);
  const lang = currentSession.language;
  const toolCalls = [];
  let intent = 'general';
  let reply = '';
  let recommendedDishes = [];
  let orderPlaced = null;
  let waiterCalled = null;
  let discussedDishIds = [];

  const finalize = () => {
    currentSession = getSession(normalizedTableId);
    const cart = viewCart({ tableId: normalizedTableId });
    if (recordHistory) {
      appendSessionHistory(normalizedTableId, {
        role: 'user',
        text: inputText,
        language: lang,
      });
      appendSessionHistory(normalizedTableId, {
        role: 'assistant',
        text: reply,
        language: lang,
        meta: {
          intent,
          engine: 'fallback_nlu',
          dishIds: discussedDishIds,
          recommendedDishIds: recommendedDishes.map((d) => d.id),
        },
      });
      currentSession = getSession(normalizedTableId);
    }
    return {
      reply,
      language: lang,
      engine: 'fallback_nlu',
      intent,
      toolCalls,
      recommendedDishes,
      awaitingConfirmation: Boolean(currentSession.awaitingOrderConfirmation),
      confirmationSnapshot: currentSession.confirmationSnapshot || null,
      orderPlaced,
      waiterCalled,
      session: currentSession,
      cart,
    };
  };

  if (!inputText) {
    intent = 'greeting';
    reply = buildGreetingReply(lang);
    return finalize();
  }

  const lower = inputText.toLowerCase();

  // 1. Handle active order confirmation state (confirm or cancel)
  if (currentSession.awaitingOrderConfirmation) {
    if (isCancellationUtterance(inputText)) {
      intent = 'cancel_order_confirmation';
      updateSession(normalizedTableId, {
        awaitingOrderConfirmation: false,
        confirmationSnapshot: null,
      });
      reply = localizedText(lang, {
        en: "No problem, I haven't placed the order yet. Your items are still in the cart whenever you want to edit or confirm.",
        hi: "कोई बात नहीं, मैंने ऑर्डर अभी नहीं भेजा है। आपके आइटम कार्ट में सुरक्षित हैं, जब चाहें बदलें या कन्फर्म करें।",
        kn: "ತೊಂದರೆಯಿಲ್ಲ, ನಾನು ಇನ್ನೂ ಆರ್ಡರ್ ಕಳುಹಿಸಿಲ್ಲ. ನಿಮ್ಮ ಖಾದ್ಯಗಳು ಕಾರ್ಟ್‌ನಲ್ಲಿ ಹಾಗೆಯೇ ಇವೆ, ಬೇಕಾದಾಗ ಬದಲಿಸಿ ಅಥವಾ ದೃಢೀಕರಿಸಿ.",
        ta: "பரவாயில்லை, ஆர்டரை இன்னும் அனுப்பவில்லை. உங்கள் உணவுகள் கார்ட்டிலேயே உள்ளன; மாற்றவோ உறுதிப்படுத்தவோ சொல்லலாம்.",
        te: "పర్వాలేదు, నేను ఇంకా ఆర్డర్ పంపలేదు. మీ వంటకాలు కార్ట్‌లోనే ఉన్నాయి, ఎప్పుడైనా మార్చవచ్చు లేదా నిర్ధారించవచ్చు.",
      });
      return finalize();
    }

    if (isExplicitConfirmationUtterance(inputText)) {
      intent = 'place_order';
      const result = placeOrder({ tableId: normalizedTableId, confirmed: true });
      toolCalls.push({ name: 'place_order', args: { tableId: normalizedTableId, confirmed: true }, result });
      if (result.ok) {
        orderPlaced = result.order;
        const orderSummary = result.order.items
          .map((it) => {
            const dish = getDishDetails(it.dishId);
            return `${it.quantity}x ${dish ? formatDishDisplay(dish, lang) : it.transliteration}`;
          })
          .join(', ');
        reply = localizedText(lang, {
          en: () => `Order ${result.order.id} is confirmed and sent to the kitchen! Summary: ${orderSummary} for a total of ₹${result.order.total}.`,
          hi: () => `आपका ऑर्डर ${result.order.id} कन्फर्म होकर किचन में भेज दिया गया है! विवरण: ${orderSummary}, कुल राशि ₹${result.order.total}।`,
          kn: () => `ನಿಮ್ಮ ಆರ್ಡರ್ ${result.order.id} ದೃಢೀಕರಿಸಲ್ಪಟ್ಟು ಅಡುಗೆಮನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ! ವಿವರ: ${orderSummary}, ಒಟ್ಟು ಮೊತ್ತ ₹${result.order.total}.`,
          ta: () => `உங்கள் ஆர்டர் ${result.order.id} உறுதிப்படுத்தப்பட்டு சமையலறைக்கு அனுப்பப்பட்டது! விவரம்: ${orderSummary}, மொத்தம் ₹${result.order.total}.`,
          te: () => `మీ ఆర్డర్ ${result.order.id} నిర్ధారించబడి వంటగదికి పంపబడింది! వివరాలు: ${orderSummary}, మొత్తం ₹${result.order.total}.`,
        });
      } else {
        reply = result.error;
      }
      return finalize();
    }
  }

  // 2. Call waiter request
  if (
    /\b(?:call\s+(?:a\s+|the\s+)?waiter|waiter\s+please|need\s+(?:a\s+)?waiter|bring\s+water|call\s+staff|server\s+please|waiter\s+(?:ko\s+)?bulao|waiter\s+bulaiye|waiter\s+(?:na\s+)?kariyiri|waiter\s+kari|waiter\s+koopdunga|waiter\s+(?:ni\s+)?pilavandi)\b/i.test(
      lower
    ) ||
    /(?:वेटर\s+को\s+बुलाओ|वेटर\s+बुलाइए|ವೇಟರ್\s+ಕರೆಯಿರಿ|வெயிட்டரை\s+கூப்பிடுங்க|వెయిటర్‌ని\s+పిలవండి)/.test(
      inputText
    )
  ) {
    intent = 'call_waiter';
    const result = callWaiter({ tableId: normalizedTableId, reason: inputText });
    toolCalls.push({ name: 'call_waiter', args: { tableId: normalizedTableId, reason: inputText }, result });
    waiterCalled = result.waiterCall;
    reply = localizedText(lang, {
      en: () => `I've alerted a waiter to come to Table ${normalizedTableId} right away. They'll be with you shortly!`,
      hi: () => `मैंने टेबल ${normalizedTableId} के लिए वेटर को बुला दिया है। वे अभी आपके पास पहुँच रहे हैं!`,
      kn: () => `ಟೇಬಲ್ ${normalizedTableId} ಗೆ ವೇಟರ್ ಬರುವಂತೆ ತಿಳಿಸಿದ್ದೇನೆ. ಅವರು ತಕ್ಷಣ ನಿಮ್ಮ ಬಳಿಗೆ ಬರುತ್ತಾರೆ!`,
      ta: () => `டேபிள் ${normalizedTableId}-க்கு வெயிட்டரை வரச் சொல்லியுள்ளேன். அவர்கள் உடனே வருவார்கள்!`,
      te: () => `టేబుల్ ${normalizedTableId} వద్దకు వెయిటర్‌ను పిలిచాను. వారు త్వరలో మీ వద్దకు వస్తారు!`,
    });
    return finalize();
  }

  // 3. Pure order placement trigger (no specific dish in text) -> step 1 readback
  const matchedDishesInText = findDishesInText(inputText);
  const isOrderPlacementRequest =
    matchedDishesInText.length === 0 &&
    (/\b(?:place\s+(?:my\s+|the\s+)?order|submit\s+(?:my\s+|the\s+)?order|send\s+(?:my\s+|the\s+)?order|checkout|check\s+out|ready\s+to\s+order|confirm\s+(?:my\s+|the\s+)?order|order\s+now|finish\s+order|order\s+karo|order\s+kar\s+do|order\s+kardo|order\s+maadi|order\s+madri|order\s+pannunga|order\s+cheyyandi)\b/i.test(
      lower
    ) ||
      /(?:ऑर्डर\s+करो|ऑर्डर\s+करना\s+है|ಆರ್ಡರ್\s+ಮಾಡಿ|ஆர்டர்\s+பண்ணுங்க|ఆర్డర్\s+చేయండి)/.test(
        inputText
      ));

  if (isOrderPlacementRequest) {
    intent = 'prepare_order_confirmation';
    const prep = prepareOrderConfirmation({ tableId: normalizedTableId });
    toolCalls.push({ name: 'prepare_order_confirmation', args: { tableId: normalizedTableId }, result: prep });
    if (!prep.ok) {
      reply = localizedText(lang, {
        en: "Your cart is currently empty, so there's nothing to order yet. Tell me what dishes you'd like to add!",
        hi: "आपका कार्ट अभी खाली है। पहले कुछ डिश चुनें और कार्ट में जोड़ें, फिर मैं ऑर्डर कन्फर्म करूँगा।",
        kn: "ನಿಮ್ಮ ಕಾರ್ಟ್ ಸದ್ಯಕ್ಕೆ ಖಾಲಿಯಾಗಿದೆ. ಮೊದಲು ನಿಮಗೆ ಬೇಕಾದ ಖಾದ್ಯಗಳನ್ನು ಸೇರಿಸಿ, ನಂತರ ಆರ್ಡರ್ ದೃಢೀಕರಿಸೋಣ.",
        ta: "உங்கள் கார்ட் தற்போது காலியாக உள்ளது. முதலில் உணவுகளைச் சேர்த்த பிறகு ஆர்டரை உறுதிப்படுத்தலாம்.",
        te: "మీ కార్ట్ ప్రస్తుతం ఖాళీగా ఉంది. ముందుగా వంటకాలను చేర్చండి, ఆ తర్వాత ఆర్డర్ నిర్ధారిద్దాం.",
      });
      return finalize();
    }
    const snap = prep.confirmationSnapshot;
    const summary = formatCartItemsSummary(snap, lang);
    reply = localizedText(lang, {
      en: () => `Please confirm your order for Table ${normalizedTableId}: ${summary}. Server total is ₹${snap.total}. Should I place this order?`,
      hi: () => `कृपया टेबल ${normalizedTableId} का ऑर्डर कन्फर्म करें: ${summary}। कुल राशि ₹${snap.total} है। क्या मैं ऑर्डर भेज दूँ?`,
      kn: () => `ದಯವಿಟ್ಟು ಟೇಬಲ್ ${normalizedTableId} ರ ಆರ್ಡರ್ ದೃಢೀಕರಿಸಿ: ${summary}. ಒಟ್ಟು ಮೊತ್ತ ₹${snap.total}. ನಾನು ಆರ್ಡರ್ ಕಳುಹಿಸಲೇ?`,
      ta: () => `டேபிள் ${normalizedTableId} ஆர்டரை உறுதிப்படுத்தவும்: ${summary}. மொத்தத் தொகை ₹${snap.total}. ஆர்டரை அனுப்பலாமா?`,
      te: () => `టేబుల్ ${normalizedTableId} ఆర్డర్‌ను నిర్ధారించండి: ${summary}. మొత్తం ₹${snap.total}. నేను ఈ ఆర్డర్‌ను పంపమంటారా?`,
    });
    return finalize();
  }

  // 4. View cart
  if (
    matchedDishesInText.length === 0 &&
    /\b(?:view\s+cart|show\s+(?:my\s+)?cart|what(?:'s|\s+is)\s+in\s+(?:my\s+)?cart|my\s+cart|check\s+cart|cart\s+dikhao|mera\s+cart|cart\s+kaatunga)\b/i.test(
      lower
    )
  ) {
    intent = 'view_cart';
    const cart = viewCart({ tableId: normalizedTableId });
    toolCalls.push({ name: 'view_cart', args: { tableId: normalizedTableId }, result: cart });
    if (cart.items.length === 0) {
      reply = localizedText(lang, {
        en: "Your cart is currently empty. Ask me for recommendations or tell me any dish you'd like to add!",
        hi: "आपका कार्ट अभी खाली है। आप मुझसे सुझाव माँग सकते हैं या कोई भी डिश जोड़ने के लिए कह सकते हैं!",
        kn: "ನಿಮ್ಮ ಕಾರ್ಟ್ ಸದ್ಯಕ್ಕೆ ಖಾಲಿಯಾಗಿದೆ. ಶಿಫಾರಸುಗಳನ್ನು ಕೇಳಿ ಅಥವಾ ಯಾವುದೇ ಖಾದ್ಯವನ್ನು ಸೇರಿಸಲು ಹೇಳಿ!",
        ta: "உங்கள் கார்ட் தற்போது காலியாக உள்ளது. பரிந்துரைகளைக் கேட்கலாம் அல்லது உணவுகளைச் சேர்க்கச் சொல்லலாம்!",
        te: "మీ కార్ట్ ప్రస్తుతం ఖాళీగా ఉంది. సూచనలు అడగండి లేదా ఏదైనా వంటకం చేర్చమని చెప్పండి!",
      });
    } else {
      const summary = formatCartItemsSummary(cart, lang);
      reply = localizedText(lang, {
        en: () => `Your cart has ${summary}, with a total of ₹${cart.total}. Say "place my order" whenever you're ready!`,
        hi: () => `आपके कार्ट में ${summary} है, और कुल राशि ₹${cart.total} है। ऑर्डर भेजने के लिए "ऑर्डर करो" कहें!`,
        kn: () => `ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಲ್ಲಿ ${summary} ಇದೆ, ಒಟ್ಟು ಮೊತ್ತ ₹${cart.total}. ಸಿದ್ಧವಾದಾಗ "ಆರ್ಡರ್ ಮಾಡಿ" ಎಂದು ಹೇಳಿ!`,
        ta: () => `உங்கள் கார்ட்டில் ${summary} உள்ளது, மொத்தம் ₹${cart.total}. தயாரானதும் "ஆர்டர் பண்ணுங்க" என்று சொல்லுங்கள்!`,
        te: () => `మీ కార్ట్‌లో ${summary} ఉంది, మొత్తం ₹${cart.total}. సిద్ధంగా ఉన్నప్పుడు "ఆర్డర్ చేయండి" అని చెప్పండి!`,
      });
    }
    return finalize();
  }

  // 5. Multi-item / single-item cart actions (add, remove, update quantity)
  const hasCartVerb =
    /\b(?:add|remove|delete|drop|update|change|set|make\s+it|hatao|hatado|nikalo|jodo|daalo|dalo|kam\s+karo|badlo|haaki|haki|tegi|tegeyiri|kodi|kodri|podunga|edunga|neekunga|maathunga|veyyandi|teeyandi|teeseyandi|marchandi|ivvandi)\b/i.test(
      lower
    ) ||
    /(?:जोड़ो|डालो|हटाओ|निकालो|ಬದಲಿಸಿ|ಹಾಕಿ|ತೆಗೆಯಿರಿ|ಕೊಡಿ|நீக்கு|சேர்|கொடு|తీసేయండి|చేర్చండి|ఇవ్వండి)/.test(
      inputText
    ) ||
    (/\b(?:order|want|get|bring|give\s+me|beku|chahiye|venum|kavali)\b/i.test(lower) &&
      matchedDishesInText.length > 0 &&
      !/\b(?:recommend|suggest|batao|heli|sollunga|cheppandi|what\s+is|is\s+it|does\s+it)\b/i.test(lower));

  const isPureQuestion =
    /\b(?:what\s+is|tell\s+me\s+about|how\s+much|does\s+it|is\s+it|what\s+are|ingredients|allergens|available\?|have\s+peanuts)\b/i.test(
      lower
    ) && !hasCartVerb;

  if (hasCartVerb && !isPureQuestion) {
    const clauses = splitCartClauses(inputText);
    let lastAction = null;
    const addedSummaries = [];
    const removedSummaries = [];
    const updatedSummaries = [];
    const soldOutItems = [];
    const dietaryBlockedItems = [];
    const notInCartItems = [];
    const unknownItems = [];
    let anyCartActionAttempted = false;

    for (const clause of clauses) {
      let action = detectClauseAction(clause, lastAction);
      if (!action) continue;
      lastAction = action;

      let clauseDishes = findDishesInText(clause);
      let explicitQty = extractQuantityFromClause(clause);

      // Handle anaphoric "add it" / "add 2 of those"
      if (clauseDishes.length === 0 && /\b(?:it|that|this|those|one|more)\b/i.test(clause)) {
        const lastId = extractLastDiscussedDishId(currentSession);
        if (lastId) {
          const d = getDishDetails(lastId);
          if (d) clauseDishes = [{ dish: d }];
        }
      }

      if (clauseDishes.length === 0) {
        const unknownCand = looksLikeUnknownDishCandidate(clause);
        if (unknownCand) {
          unknownItems.push(unknownCand);
          anyCartActionAttempted = true;
        }
        continue;
      }

      for (const { dish } of clauseDishes) {
        anyCartActionAttempted = true;
        discussedDishIds.push(dish.id);

        if (action === 'add') {
          const qty = explicitQty || 1;
          const allowDietaryOverride = /\b(?:anyway|ignore\s+dietary|override)\b/i.test(lower);
          const conflicts = checkDishDietaryConflicts(dish, currentSession.dietaryPrefs);
          if (conflicts.length > 0 && !allowDietaryOverride && dish.available) {
            const safeAlts = findSimilarAvailableDishes(dish, {
              dietaryPrefs: currentSession.dietaryPrefs,
              limit: 3,
            });
            dietaryBlockedItems.push({ dish, conflicts, alternatives: safeAlts });
            recommendedDishes.push(...safeAlts);
            continue;
          }

          const res = addToCart({
            tableId: normalizedTableId,
            dishIdOrName: dish.id,
            quantity: qty,
          });
          toolCalls.push({
            name: 'add_to_cart',
            args: { tableId: normalizedTableId, dishIdOrName: dish.id, quantity: qty },
            result: res,
          });
          if (res.ok) {
            addedSummaries.push(`${qty}x ${formatDishDisplay(dish, lang)}`);
          } else if (res.code === 'DISH_SOLD_OUT') {
            soldOutItems.push({ dish, alternatives: res.alternatives || [] });
            recommendedDishes.push(...(res.alternatives || []));
          }
        } else if (action === 'remove') {
          const res = removeFromCart({
            tableId: normalizedTableId,
            dishIdOrName: dish.id,
            ...(explicitQty ? { quantity: explicitQty } : {}),
          });
          toolCalls.push({
            name: 'remove_from_cart',
            args: { tableId: normalizedTableId, dishIdOrName: dish.id, ...(explicitQty ? { quantity: explicitQty } : {}) },
            result: res,
          });
          if (res.ok) {
            removedSummaries.push(formatDishDisplay(dish, lang));
          } else if (res.code === 'ITEM_NOT_IN_CART') {
            notInCartItems.push(formatDishDisplay(dish, lang));
          }
        } else if (action === 'update') {
          const targetQty = explicitQty !== null ? explicitQty : 1;
          const res = updateCartQuantity({
            tableId: normalizedTableId,
            dishIdOrName: dish.id,
            quantity: targetQty,
          });
          toolCalls.push({
            name: 'update_quantity',
            args: { tableId: normalizedTableId, dishIdOrName: dish.id, quantity: targetQty },
            result: res,
          });
          if (res.ok) {
            if (targetQty === 0) {
              removedSummaries.push(formatDishDisplay(dish, lang));
            } else {
              updatedSummaries.push(`${formatDishDisplay(dish, lang)} → ${targetQty}`);
            }
          } else if (res.code === 'DISH_SOLD_OUT') {
            soldOutItems.push({ dish, alternatives: res.alternatives || [] });
            recommendedDishes.push(...(res.alternatives || []));
          } else if (res.code === 'ITEM_NOT_IN_CART') {
            notInCartItems.push(formatDishDisplay(dish, lang));
          }
        }
      }
    }

    if (anyCartActionAttempted) {
      intent = 'cart_update';
      const cart = viewCart({ tableId: normalizedTableId });
      const partsEn = [];
      const partsHi = [];
      const partsKn = [];
      const partsTa = [];
      const partsTe = [];

      if (addedSummaries.length) {
        partsEn.push(`Added ${addedSummaries.join(', ')}`);
        partsHi.push(`${addedSummaries.join(', ')} कार्ट में जोड़ दिया`);
        partsKn.push(`${addedSummaries.join(', ')} ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲಾಗಿದೆ`);
        partsTa.push(`${addedSummaries.join(', ')} கார்ட்டில் சேர்க்கப்பட்டது`);
        partsTe.push(`${addedSummaries.join(', ')} కార్ట్‌లో చేర్చబడింది`);
      }
      if (updatedSummaries.length) {
        partsEn.push(`Updated ${updatedSummaries.join(', ')}`);
        partsHi.push(`${updatedSummaries.join(', ')} अपडेट कर दिया`);
        partsKn.push(`${updatedSummaries.join(', ')} ನವೀಕರಿಸಲಾಗಿದೆ`);
        partsTa.push(`${updatedSummaries.join(', ')} புதுப்பிக்கப்பட்டது`);
        partsTe.push(`${updatedSummaries.join(', ')} అప్‌డేట్ చేయబడింది`);
      }
      if (removedSummaries.length) {
        partsEn.push(`Removed ${removedSummaries.join(', ')}`);
        partsHi.push(`${removedSummaries.join(', ')} हटा दिया`);
        partsKn.push(`${removedSummaries.join(', ')} ತೆಗೆದುಹಾಕಲಾಗಿದೆ`);
        partsTa.push(`${removedSummaries.join(', ')} நீக்கப்பட்டது`);
        partsTe.push(`${removedSummaries.join(', ')} తొలగించబడింది`);
      }
      if (soldOutItems.length) {
        const first = soldOutItems[0];
        const dLabel = formatDishDisplay(first.dish, lang);
        const altStr = formatDishListForReply(first.alternatives, lang, 3);
        partsEn.push(`${dLabel} is currently sold out${altStr ? `; similar available options are ${altStr}` : ''}`);
        partsHi.push(`${dLabel} अभी सोल्ड आउट है${altStr ? `; इसकी जगह आप ${altStr} ले सकते हैं` : ''}`);
        partsKn.push(`${dLabel} ಸದ್ಯಕ್ಕೆ ಸೋಲ್ಡ್ ಔಟ್ ಆಗಿದೆ${altStr ? `; ಬದಲಾಗಿ ${altStr} ಲಭ್ಯವಿದೆ` : ''}`);
        partsTa.push(`${dLabel} தற்போது விற்றுவிட்டது${altStr ? `; பதிலாக ${altStr} உள்ளது` : ''}`);
        partsTe.push(`${dLabel} ప్రస్తుతం అయిపోయింది${altStr ? `; బదులుగా ${altStr} అందుబాటులో ఉన్నాయి` : ''}`);
      }
      if (dietaryBlockedItems.length) {
        const first = dietaryBlockedItems[0];
        const dLabel = formatDishDisplay(first.dish, lang);
        const altStr = formatDishListForReply(first.alternatives, lang, 3);
        partsEn.push(`Skipped ${dLabel} because it conflicts with your dietary preferences (${first.conflicts.join(', ')})${altStr ? `; try ${altStr}` : ''}`);
        partsHi.push(`${dLabel} आपकी डाइटरी पसंद (${first.conflicts.join(', ')}) से मेल नहीं खाता${altStr ? `; इसकी जगह ${altStr} देखें` : ''}`);
        partsKn.push(`${dLabel} ನಿಮ್ಮ ಆಹಾರ ಆದ್ಯತೆಗಳಿಗೆ (${first.conflicts.join(', ')}) ಹೊಂದುವುದಿಲ್ಲ${altStr ? `; ಬದಲಾಗಿ ${altStr} ನೋಡಿ` : ''}`);
        partsTa.push(`${dLabel} உங்கள் உணவு விருப்பத்திற்கு (${first.conflicts.join(', ')}) பொருந்தாது${altStr ? `; பதிலாக ${altStr} பாருங்கள்` : ''}`);
        partsTe.push(`${dLabel} మీ ఆహార ప్రాధాన్యతలకు (${first.conflicts.join(', ')}) సరిపోదు${altStr ? `; బదులుగా ${altStr} చూడండి` : ''}`);
      }
      if (notInCartItems.length) {
        partsEn.push(`${notInCartItems.join(', ')} was not in your cart`);
        partsHi.push(`${notInCartItems.join(', ')} आपके कार्ट में नहीं था`);
        partsKn.push(`${notInCartItems.join(', ')} ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಲ್ಲಿ ಇರಲಿಲ್ಲ`);
        partsTa.push(`${notInCartItems.join(', ')} உங்கள் கார்ட்டில் இல்லை`);
        partsTe.push(`${notInCartItems.join(', ')} మీ కార్ట్‌లో లేదు`);
      }
      if (unknownItems.length) {
        partsEn.push(`"${unknownItems.join(', ')}" is not on our menu — would you like me to call a waiter for assistance?`);
        partsHi.push(`"${unknownItems.join(', ')}" हमारे मेन्यू में नहीं है — क्या मैं वेटर को बुलाऊँ?`);
        partsKn.push(`"${unknownItems.join(', ')}" ನಮ್ಮ ಮೆನುವಿನಲ್ಲಿ ಇಲ್ಲ — ವೇಟರ್ ಅನ್ನು ಕರೆಯಲೇ?`);
        partsTa.push(`"${unknownItems.join(', ')}" எங்கள் மெனுவில் இல்லை — வெயிட்டரை அழைக்கட்டுமா?`);
        partsTe.push(`"${unknownItems.join(', ')}" మా మెనూలో లేదు — వెయిటర్‌ను పిలవమంటారా?`);
      }

      const cartFooter = {
        en: cart.items.length > 0 ? `Your cart total is now ₹${cart.total} (${cart.itemCount} item${cart.itemCount === 1 ? '' : 's'}).` : 'Your cart is empty.',
        hi: cart.items.length > 0 ? `अब आपके कार्ट में ${cart.itemCount} आइटम हैं और कुल राशि ₹${cart.total} है।` : 'आपका कार्ट अभी खाली है।',
        kn: cart.items.length > 0 ? `ಈಗ ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಲ್ಲಿ ${cart.itemCount} ಖಾದ್ಯಗಳಿದ್ದು, ಒಟ್ಟು ಮೊತ್ತ ₹${cart.total} ಆಗಿದೆ.` : 'ನಿಮ್ಮ ಕಾರ್ಟ್ ಖಾಲಿಯಾಗಿದೆ.',
        ta: cart.items.length > 0 ? `இப்போது உங்கள் கார்ட்டில் ${cart.itemCount} உணவுகள் உள்ளன, மொத்தம் ₹${cart.total}.` : 'உங்கள் கார்ட் காலியாக உள்ளது.',
        te: cart.items.length > 0 ? `ఇప్పుడు మీ కార్ట్‌లో ${cart.itemCount} వంటకాలు ఉన్నాయి, మొత్తం ₹${cart.total}.` : 'మీ కార్ట్ ఖాళీగా ఉంది.',
      };

      const bodyByLang = {
        en: partsEn.join('. '),
        hi: partsHi.join('। '),
        kn: partsKn.join('. '),
        ta: partsTa.join('. '),
        te: partsTe.join('. '),
      };
      const body = bodyByLang[lang] || bodyByLang.en;
      const footer = unknownItems.length && !addedSummaries.length && !removedSummaries.length ? '' : ` ${cartFooter[lang] || cartFooter.en}`;
      reply = `${body}${body.endsWith('.') || body.endsWith('।') || body.endsWith('?') ? '' : '.'}${footer}`.trim();

      // Deduplicate recommendedDishes
      const seenIds = new Set();
      recommendedDishes = recommendedDishes.filter((d) => {
        if (!d || seenIds.has(d.id)) return false;
        seenIds.add(d.id);
        return true;
      });
      return finalize();
    }
  }

  // 6. Dish details / ingredients / spice / allergen Q&A
  const isAnaphoraQuestion =
    matchedDishesInText.length === 0 &&
    (/\b(?:it|this|that|those|iske|isme|usme|idaralli|adaralli|idhula|adhula|deentlo|daantlo)\b/i.test(lower) ||
      /(?:इसमें|इसके|ಇದರಲ್ಲಿ|ಅದರಲ್ಲಿ|இதில்|அதில்|దీనిలో|దానిలో)/.test(inputText)) &&
    (/\b(?:spicy|spice|peanuts|peanut|nuts|cashew|cashews|dairy|milk|gluten|allergen|allergens|ingredients|vegan|vegetarian|jain|price|cost|onion|garlic|have|contain|teekha|khara|kaaram)\b/i.test(
      lower
    ) ||
      /(?:तीखा|मूंगफली|सामग्री|ಖಾರ|ಶೇಂಗಾ|ಪದಾರ್ಥ|காரம்|வேர்க்கடலை|కారం|వేరుశనగ)/.test(inputText));

  if (matchedDishesInText.length === 1 || isAnaphoraQuestion) {
    const targetId =
      matchedDishesInText.length === 1
        ? matchedDishesInText[0].dish.id
        : extractLastDiscussedDishId(currentSession);

    if (targetId) {
      const dish = getDishDetails(targetId);
      toolCalls.push({ name: 'get_dish_details', args: { dishIdOrName: targetId }, result: dish });
      if (dish) {
        intent = dish.available ? 'dish_details' : 'sold_out_inquiry';
        discussedDishIds.push(dish.id);
        const built = buildDishDetailsReply(dish, inputText, lang, currentSession.dietaryPrefs);
        reply = built.reply;
        recommendedDishes = built.recommendedDishes;
        return finalize();
      }
    }
  }

  // 7. Unknown / off-menu dish check (only if user asked about a specific unknown dish name and NOT a general filter/dietary query)
  const categoryFilter = extractCategory(inputText);
  const maxPrice = extractMaxPrice(inputText);
  const maxSpice = extractMaxSpice(inputText);
  const queryDiet = extractQueryDiet(inputText);

  const hasExplicitSearchFilters = Boolean(categoryFilter || maxPrice !== null || maxSpice !== null || queryDiet);
  const hasDietarySignal = Boolean(
    dietaryExtract.changed ||
      dietaryExtract.detectedAny ||
      /\b(?:vegan|jain|gluten[\s-]?free|dairy[\s-]?free|peanut[\s-]?free|without\s+(?:peanuts|dairy|gluten|onion|garlic))\b/i.test(
        lower
      )
  );
  const unknownCandidate =
    !hasExplicitSearchFilters && !hasDietarySignal ? looksLikeUnknownDishCandidate(inputText) : null;

  if (unknownCandidate) {
    intent = 'off_menu_dish';
    reply = localizedText(lang, {
      en: () => `I'm sorry, "${unknownCandidate}" is not on our menu and I don't have details for it. Would you like me to call a waiter to assist you, or show you available dishes instead?`,
      hi: () => `माफ़ कीजिए, "${unknownCandidate}" हमारे मेन्यू में नहीं है और मेरे पास इसकी जानकारी नहीं है। क्या मैं आपकी मदद के लिए वेटर को बुलाऊँ या उपलब्ध डिश दिखाऊँ?`,
      kn: () => `ಕ್ಷಮಿಸಿ, "${unknownCandidate}" ನಮ್ಮ ಮೆನುವಿನಲ್ಲಿ ಇಲ್ಲ ಮತ್ತು ನನಗೆ ಅದರ ಮಾಹಿತಿ ತಿಳಿದಿಲ್ಲ. ಸಹಾಯಕ್ಕಾಗಿ ವೇಟರ್ ಅನ್ನು ಕರೆಯಲೇ ಅಥವಾ ಲಭ್ಯವಿರುವ ಖಾದ್ಯಗಳನ್ನು ತೋರಿಸಲೇ?`,
      ta: () => `மன்னிக்கவும், "${unknownCandidate}" எங்கள் மெனுவில் இல்லை, அதைப் பற்றிய தகவல் என்னிடம் இல்லை. உதவிக்கு வெயிட்டரை அழைக்கட்டுமா அல்லது உள்ள உணவுகளைக் காட்டட்டுமா?`,
      te: () => `క్షమించండి, "${unknownCandidate}" మా మెనూలో లేదు మరియు దాని వివరాలు నా వద్ద లేవు. సహాయం కోసం వెయిటర్‌ను పిలవమంటారా లేదా అందుబాటులో ఉన్న వంటకాలు చూపించమంటారా?`,
    });
    return finalize();
  }

  // 8. Pure dietary statement without explicit category/search request
  const hasExplicitSearchVerb =
    /\b(?:recommend|suggest|show|menu|list|options|available|do\s+you\s+have|got\s+any|anything|what\s+(?:can|do)|batao|bataiye|dikhao|dikhaiye|heli|torsi|torisi|sollunga|kaatunga|cheppandi|chupinchandi)\b/i.test(
      lower
    ) ||
    /(?:बताओ|बताइए|दिखाओ|ಹೇಳಿ|ತೋರಿಸಿ|சொல்லுங்க|காட்டுங்க|చెప్పండి|చూపించండి)/.test(inputText);

  const isSearchQuery = Boolean(hasExplicitSearchFilters || hasExplicitSearchVerb);

  if ((dietaryExtract.changed || dietaryExtract.detectedAny) && !isSearchQuery) {
    intent = 'update_dietary_preferences';
    const safeMatches = searchMenu({ tableId: normalizedTableId });
    toolCalls.push({
      name: 'update_dietary_preferences',
      args: dietaryExtract.prefs,
      result: { ok: true, dietaryPrefs: dietaryExtract.prefs },
    });
    toolCalls.push({
      name: 'search_menu',
      args: { tableId: normalizedTableId },
      result: safeMatches,
    });
    recommendedDishes = safeMatches.slice(0, 4);
    reply = buildDietarySavedReply(currentSession.dietaryPrefs, recommendedDishes, lang);
    return finalize();
  }

  // 9. Menu Search & Recommendations
  if (isSearchQuery || hasDietarySignal || matchedDishesInText.length > 1) {
    intent = 'search_menu';
    const searchFilters = {
      tableId: normalizedTableId,
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...(queryDiet ? { diet: queryDiet } : {}),
      ...(maxPrice !== null ? { maxPrice } : {}),
      ...(maxSpice !== null ? { maxSpice } : {}),
      availableOnly: true,
    };

    const matches = searchMenu(searchFilters);
    toolCalls.push({ name: 'search_menu', args: searchFilters, result: matches });

    if (matches.length === 0) {
      // Check if dietary preferences caused conflict with e.g. non-veg request
      if (queryDiet === 'non-veg' && currentSession.dietaryPrefs.vegetarian) {
        reply = localizedText(lang, {
          en: "Your table currently has Vegetarian preferences active, so non-veg dishes are filtered out. Say 'clear dietary preferences' if you'd like to see non-veg options.",
          hi: "आपकी टेबल के लिए अभी शाकाहारी प्राथमिकता लागू है, इसलिए नॉन-वेज डिश फ़िल्टर की गई हैं। नॉन-वेज देखने के लिए कहें 'डाइटरी प्राथमिकता हटाओ'।",
          kn: "ನಿಮ್ಮ ಟೇಬಲ್‌ನಲ್ಲಿ ಸಸ್ಯಾಹಾರಿ ಆದ್ಯತೆ ಸಕ್ರಿಯವಾಗಿದೆ, ಆದ್ದರಿಂದ ಮಾಂಸಾಹಾರಿ ಖಾದ್ಯಗಳನ್ನು ತೋರಿಸಲಾಗಿಲ್ಲ. ಬದಲಾಯಿಸಲು 'ಆಹಾರ ಆದ್ಯತೆ ತೆರವುಗೊಳಿಸಿ' ಎಂದು ಹೇಳಿ.",
          ta: "உங்கள் டேபிளில் சைவ உணவு விருப்பம் செயலில் உள்ளது. அசைவ உணவுகளைப் பார்க்க 'உணவு விருப்பங்களை நீக்கு' என்று சொல்லுங்கள்.",
          te: "మీ టేబుల్‌కు ప్రస్తుతం శాకాహార ప్రాధాన్యత సెట్ చేయబడి ఉంది. నాన్-వెజ్ చూడాలంటే 'ఆహార ప్రాధాన్యతలను క్లియర్ చేయండి' అని చెప్పండి.",
        });
        return finalize();
      }

      const fallbackAvailable = searchMenu({ tableId: normalizedTableId, availableOnly: true }).slice(0, 3);
      recommendedDishes = fallbackAvailable;
      const altList = formatDishListForReply(fallbackAvailable, lang, 3);
      reply = localizedText(lang, {
        en: () => `I couldn't find an available dish matching all those exact filters.${altList ? ` Available options matching your dietary preferences include ${altList}.` : ''}`,
        hi: () => `इन सभी शर्तों से मेल खाने वाली कोई उपलब्ध डिश नहीं मिली।${altList ? ` आपकी पसंद के अनुसार उपलब्ध विकल्प हैं: ${altList}।` : ''}`,
        kn: () => `ಈ ಎಲ್ಲಾ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಹೊಂದುವ ಖಾದ್ಯಗಳು ಲಭ್ಯವಿಲ್ಲ.${altList ? ` ನಿಮ್ಮ ಆದ್ಯತೆಗೆ ತಕ್ಕಂತೆ ಲಭ್ಯವಿರುವ ಖಾದ್ಯಗಳು: ${altList}.` : ''}`,
        ta: () => `இந்த எல்லா நிபந்தனைகளுக்கும் பொருந்தும் உணவுகள் இல்லை.${altList ? ` உங்களுக்குப் பொருந்தும் கிடைக்கும் உணவுகள்: ${altList}.` : ''}`,
        te: () => `ఈ ఫిల్టర్లన్నింటికీ సరిపోయే వంటకాలు అందుబాటులో లేవు.${altList ? ` మీ ప్రాధాన్యతలకు తగిన వంటకాలు: ${altList}.` : ''}`,
      });
      return finalize();
    }

    // Prefer mildest or spicier sort if requested, otherwise keep relevance/price
    const sorted = [...matches];
    if (/\b(?:cheap|cheapest|budget|affordable|sasta|kadime\s+bele)\b/i.test(lower)) {
      sorted.sort((a, b) => a.price - b.price);
    } else if (/\b(?:spicy|hot|teekha|khara|kaaram)\b/i.test(lower) && maxSpice === null) {
      sorted.sort((a, b) => b.spiceLevel - a.spiceLevel);
    }

    recommendedDishes = sorted.slice(0, 6);
    discussedDishIds = recommendedDishes.slice(0, 3).map((d) => d.id);
    const listStr = formatDishListForReply(recommendedDishes, lang, 3);

    reply = localizedText(lang, {
      en: () => `Here are great options for you: ${listStr}. Would you like details on any of these or add one to your cart?`,
      hi: () => `आपके लिए ये बेहतरीन विकल्प हैं: ${listStr}। क्या आप इनमें से किसी की जानकारी चाहेंगे या कार्ट में जोड़ना चाहेंगे?`,
      kn: () => `ನಿಮಗಾಗಿ ಉತ್ತಮ ಆಯ್ಕೆಗಳು ಇಲ್ಲಿವೆ: ${listStr}. ಇವುಗಳಲ್ಲಿ ಯಾವುದಾದರೂ ವಿವರ ಬೇಕೇ ಅಥವಾ ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲೇ?`,
      ta: () => `உங்களுக்கான சிறந்த உணவுகள்: ${listStr}. இவற்றில் எதையும் கார்ட்டில் சேர்க்கவா அல்லது விவரம் சொல்லவா?`,
      te: () => `మీ కోసం మంచి ఎంపికలు ఇవిగో: ${listStr}. వీటిలో దేని గురించైనా వివరాలు కావాలా లేదా కార్ట్‌లో చేర్చమంటారా?`,
    });
    return finalize();
  }

  // 10. Greetings / Thanks / General fallback
  if (
    /\b(?:hi|hello|hey|namaste|namaskara|vanakkam|namaskaram|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|shukriya|dhanyavaad|dhanyavada|nandri|dhanyavadalu|help)\b/i.test(
      lower
    )
  ) {
    intent = 'greeting';
    reply = buildGreetingReply(lang);
    return finalize();
  }

  // Anything else unrecognised -> be honest and helpful (never hallucinate dishes/prices)
  intent = 'off_menu_or_unclear';
  reply = localizedText(lang, {
    en: "I'm not sure about that item or request from our menu. I can help you browse dishes, check ingredients, or call a waiter to your table if you'd like!",
    hi: "मुझे हमारे मेन्यू में इसकी सटीक जानकारी नहीं मिली। मैं आपको उपलब्ध डिश दिखा सकता हूँ, सामग्री बता सकता हूँ, या वेटर को बुला सकता हूँ!",
    kn: "ನಮ್ಮ ಮೆನುವಿನಲ್ಲಿ ಇದರ ಬಗ್ಗೆ ನಿಖರ ಮಾಹಿತಿ ಸಿಗಲಿಲ್ಲ. ನಾನು ನಿಮಗೆ ಮೆನು ತೋರಿಸಬಹುದು, ಪದಾರ್ಥಗಳನ್ನು ತಿಳಿಸಬಹುದು, ಅಥವಾ ವೇಟರ್ ಅನ್ನು ಕರೆಯಬಹುದು!",
    ta: "எங்கள் மெனுவில் இதைப் பற்றிய சரியான தகவல் கிடைக்கவில்லை. நான் மெனு உணவுகளைக் காட்டலாம், பொருட்களைச் சொல்லலாம், அல்லது வெயிட்டரை அழைக்கலாம்!",
    te: "మా మెనూలో దీని గురించి ఖచ్చితమైన సమాచారం దొరకలేదు. నేను మీకు మెనూ చూపించగలను, పదార్థాలు చెప్పగలను, లేదా వెయిటర్‌ను పిలవగలను!",
  });
  return finalize();
}

export const runFallbackNlu = processFallbackTurn;
