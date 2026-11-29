import {
  RESTAURANT_INFO,
  TABLES,
  MENU_CATEGORIES,
  SUPPORTED_LANGUAGES,
  LANGUAGE_MAP,
  MENU_ITEMS,
  getDishDisplayName,
} from '../../../shared/menuData.mjs';

export {
  RESTAURANT_INFO,
  TABLES,
  MENU_CATEGORIES,
  SUPPORTED_LANGUAGES,
  LANGUAGE_MAP,
  MENU_ITEMS,
  getDishDisplayName,
};

export const LANGUAGE_PICKER_OPTIONS = [
  { code: 'en', shortLabel: 'EN', nativeName: 'English', bcp47: 'en-IN' },
  { code: 'hi', shortLabel: 'हिं', nativeName: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'kn', shortLabel: 'ಕನ್ನಡ', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  { code: 'ta', shortLabel: 'தமிழ்', nativeName: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'te', shortLabel: 'తెలుగు', nativeName: 'తెలుగు', bcp47: 'te-IN' },
];

export function getLanguageMeta(code = 'en') {
  return (
    LANGUAGE_PICKER_OPTIONS.find((item) => item.code === code) ||
    LANGUAGE_PICKER_OPTIONS[0]
  );
}

export function getBcp47ForLang(code = 'en') {
  return LANGUAGE_MAP[code]?.bcp47 || getLanguageMeta(code).bcp47 || 'en-IN';
}

/**
 * Always pair regional script with English transliteration so guests and staff
 * can read dishes comfortably in any language.
 */
export function formatDishNames(dish, activeLang = 'en') {
  if (!dish) {
    return { regionalScript: '', transliteration: '', combined: '' };
  }
  const transliteration = dish.transliteration || dish.name?.en || dish.id;
  const regionalScript =
    activeLang && activeLang !== 'en' && dish.name?.[activeLang]
      ? dish.name[activeLang]
      : dish.name?.kn || '';

  const combined =
    regionalScript && regionalScript !== transliteration
      ? `${regionalScript} / ${transliteration}`
      : transliteration;

  return {
    regionalScript,
    transliteration,
    combined,
  };
}

export function getWelcomeMessage(lang = 'en', tableId = '1') {
  const t = String(tableId || '1');
  switch (lang) {
    case 'hi':
      return `नमस्ते! नम्मा मने टिफिन्स, टेबल ${t} में आपका स्वागत है। आप अंग्रेज़ी, हिन्दी, कन्नड़, तमिल या तेलुगु में मेन्यू पूछ सकते हैं, खाने की पसंद बता सकते हैं, या सीधे ऑर्डर कर सकते हैं।`;
    case 'kn':
      return `ನಮಸ್ಕಾರ! ನಮ್ಮ ಮನೆ ಟಿಫಿನ್ಸ್, ಟೇಬಲ್ ${t} ಗೆ ಸ್ವಾಗತ. ಕನ್ನಡ, ಇಂಗ್ಲಿಷ್, ಹಿಂದಿ, ತಮಿಳು ಅಥವಾ ತೆಲುಗಿನಲ್ಲಿ ಮೆನು ಕೇಳಿ, ರುಚಿ ಅಥವಾ ಅಲರ್ಜಿ ತಿಳಿಸಿ, ಅಥವಾ ನೇರವಾಗಿ ಆರ್ಡರ್ ಮಾಡಿ.`;
    case 'ta':
      return `வணக்கம்! நம்ம மனே டிஃபின்ஸ், டேபிள் ${t}-க்கு வரவேற்கிறோம். தமிழ், ஆங்கிலம், இந்தி, கன்னடம் அல்லது தெலுங்கில் மெனு கேட்கலாம், உணவு விருப்பங்களைச் சொல்லலாம் அல்லது ஆர்டர் செய்யலாம்.`;
    case 'te':
      return `నమస్కారం! నమ్మ మనే టిఫిన్స్, టేబుల్ ${t} కి స్వాగతం. తెలుగు, ఇంగ్లీష్, హిందీ, కన్నడ లేదా తమిళంలో మెనూ అడగండి, ఆహార ప్రాధాన్యతలు చెప్పండి లేదా ఆర్డర్ చేయండి.`;
    default:
      return `Namaskara! Welcome to Namma Mane Tiffins, Table ${t}. Speak or type in English, Hindi, Kannada, Tamil, or Telugu — ask for dishes, check ingredients, set dietary needs, or place your order.`;
  }
}

export const QUICK_SAMPLE_PHRASES = [
  {
    id: 'hi-veg-under-200',
    lang: 'hi',
    badge: 'हिं',
    label: 'Mujhe 200 rupaye ke andar ek vegetarian meal batao',
    text: 'Mujhe 200 rupaye ke andar ek vegetarian meal batao',
  },
  {
    id: 'en-bisi-bele-bath',
    lang: 'en',
    badge: 'EN',
    label: 'What is Bisi Bele Bath? Is it spicy?',
    text: 'What is Bisi Bele Bath? Is it spicy?',
  },
  {
    id: 'kn-order-dosa',
    lang: 'kn',
    badge: 'ಕನ್ನಡ',
    label: 'ನನಗೆ ಎರಡು ಮಸಾಲೆ ದೋಸೆ ಕೊಡಿ',
    text: 'ನನಗೆ ಎರಡು ಮಸಾಲೆ ದೋಸೆ ಕೊಡಿ',
  },
  {
    id: 'en-add-multi',
    lang: 'en',
    badge: 'EN',
    label: 'Add two masala dosas and one filter coffee',
    text: 'Add two masala dosas and one filter coffee',
  },
  {
    id: 'en-sold-out',
    lang: 'en',
    badge: 'EN',
    label: 'Do you have Donne Biryani?',
    text: 'Do you have Donne Biryani?',
  },
  {
    id: 'en-place-order',
    lang: 'en',
    badge: 'EN',
    label: 'Place my order',
    text: 'Place my order',
  },
];

const EXTRA_SUGGESTIONS = {
  hi: ['₹200 के अंदर शाकाहारी खाना सुझाइए', 'मसाला डोसा में क्या है?', 'मेरी कार्ट दिखाइए'],
  kn: ['₹200 ಒಳಗೆ ಸಸ್ಯಾಹಾರಿ ಊಟವನ್ನು ಸೂಚಿಸಿ', 'ಮಸಾಲೆ ದೋಸೆಯಲ್ಲಿ ಏನಿದೆ?', 'ನನ್ನ ಕಾರ್ಟ್ ತೋರಿಸಿ'],
  ta: ['₹200க்குள் சைவ உணவு பரிந்துரைக்கவும்', 'மசாலா தோசையில் என்ன இருக்கிறது?', 'எனது கார்ட்டைக் காட்டுங்கள்'],
  te: ['₹200 లోపు శాఖాహార భోజనం సూచించండి', 'మసాలా దోసలో ఏముంది?', 'నా కార్ట్ చూపించండి'],
};

export function getQuickSuggestions(language = null) {
  if (!language) return QUICK_SAMPLE_PHRASES;
  if (language === 'all') {
    return [
      ...QUICK_SAMPLE_PHRASES,
      ...['ta', 'te'].map((code) => {
        const text = EXTRA_SUGGESTIONS[code][0];
        return { id: `${code}-all-0`, lang: code, badge: getLanguageMeta(code).shortLabel, label: text, text };
      }),
    ];
  }
  const existing = QUICK_SAMPLE_PHRASES.filter((phrase) => phrase.lang === language);
  const badge = getLanguageMeta(language).shortLabel;
  const extra = (EXTRA_SUGGESTIONS[language] || []).map((text, index) => ({
    id: `${language}-extra-${index}`, lang: language, badge, label: text, text,
  }));
  return [...existing, ...extra];
}

export const MIC_STATUS_LABELS = {
  en: {
    idle: 'Tap to Speak',
    listening: 'Listening… Tap to send',
    processing: 'Thinking…',
    speaking: 'Speaking… Tap to stop',
  },
  hi: {
    idle: 'बोलने के लिए टैप करें',
    listening: 'सुन रहा हूँ… भेजने के लिए टैप करें',
    processing: 'समझ रहा हूँ…',
    speaking: 'बोल रहा हूँ… रोकने के लिए टैप करें',
  },
  kn: {
    idle: 'ಮಾತನಾಡಲು ಟ್ಯಾಪ್ ಮಾಡಿ',
    listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ… ಕಳುಹಿಸಲು ಟ್ಯಾಪ್ ಮಾಡಿ',
    processing: 'ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇನೆ…',
    speaking: 'ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ… ನಿಲ್ಲಿಸಲು ಟ್ಯಾಪ್ ಮಾಡಿ',
  },
  ta: {
    idle: 'பேச தட்டவும்',
    listening: 'கேட்கிறேன்… அனுப்ப தட்டவும்',
    processing: 'சிந்திக்கிறேன்…',
    speaking: 'பேசுகிறேன்… நிறுத்த தட்டவும்',
  },
  te: {
    idle: 'మాట్లాడటానికి ట్యాప్ చేయండి',
    listening: 'వింటున్నాను… పంపడానికి ట్యాప్ చేయండి',
    processing: 'ఆలోచిస్తున్నాను…',
    speaking: 'మాట్లాడుతున్నాను… ఆపడానికి ట్యాప్ చేయండి',
  },
};

export function formatEngineLabel(engine) {
  if (!engine) return 'Assistant';
  const norm = String(engine).toLowerCase();
  if (norm.includes('gemini')) return 'Gemini AI';
  if (norm.includes('sarvam')) return 'Sarvam AI';
  if (norm.includes('fallback') || norm.includes('nlu') || norm.includes('local')) {
    return 'Multilingual NLU';
  }
  return engine;
}

export function formatElapsedTime(isoTimestamp, nowMs = Date.now()) {
  if (!isoTimestamp) return 'just now';
  const created = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(created)) return 'just now';
  const diffSec = Math.max(0, Math.floor((nowMs - created) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ${diffMin % 60}m ago`;
}
