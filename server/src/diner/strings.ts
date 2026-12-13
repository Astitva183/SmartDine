import type { DinerLanguage } from '@smartdine/shared';

/**
 * Replies for the rule-based assistant (used when Gemini is off or fails).
 * The Gemini assistant writes its own replies in the diner's language.
 */
type Key = 'soldOut' | 'hello' | 'found' | 'none' | 'added' | 'removed' | 'staff' | 'confirm' | 'empty' | 'status' | 'info' | 'unknown' | 'which';

const S: Record<DinerLanguage, Record<Key, string>> = {
  en: {
    soldOut: 'sold out right now. You might like one of these instead.',
    hello: 'Namaskara, welcome to Namma Darshini! I can suggest something to eat, tell you what is in any dish, and send your order to the kitchen. Before we start: does anyone at the table have a food allergy?',
    found: 'Here are my picks from our menu:',
    none: 'Nothing on our menu matches that exactly. Try a different budget or preference.',
    added: 'Added to your cart: {items}.',
    removed: 'Updated your cart.',
    staff: 'I have called a staff member to your table.',
    confirm: 'Your cart has {count} {itemsLabel}, ₹{total} in all. Tap Place order to send it to the kitchen.',
    empty: 'Your cart is empty. Tell me what you would like, or ask for a suggestion.',
    status: 'Your order is {stage}.',
    info: '{name}: {description} Main ingredients: {ingredients}. Spice: {spice}.',
    unknown: 'Sorry, I could not find that on our menu.',
    which: 'Which one would you like?',
  },
  hi: {
    soldOut: 'अभी उपलब्ध नहीं है। इनमें से कुछ पसंद आ सकता है।',
    hello: 'नमस्कार, नम्मा दर्शिनी में आपका स्वागत है! मैं खाने का सुझाव दे सकता हूँ, किसी भी व्यंजन में क्या है बता सकता हूँ, और आपका ऑर्डर रसोई तक भेज सकता हूँ। शुरू करने से पहले: क्या टेबल पर किसी को खाने से एलर्जी है?',
    found: 'हमारे मेनू से मेरे सुझाव:',
    none: 'क्षमा करें, हमारे मेनू में ऐसा कुछ नहीं मिला। बजट या पसंद बदलकर देखें।',
    added: 'कार्ट में जोड़ा: {items}।',
    removed: 'आपका कार्ट अपडेट हो गया।',
    staff: 'मैंने स्टाफ को आपकी टेबल पर बुला दिया है।',
    confirm: 'आपके कार्ट में {count} आइटम हैं, कुल ₹{total}। रसोई को भेजने के लिए "ऑर्डर करें" दबाएँ।',
    empty: 'आपका कार्ट खाली है। बताइए क्या चाहिए, या सुझाव माँगिए।',
    status: 'आपका ऑर्डर: {stage}।',
    info: '{name}: {description} मुख्य सामग्री: {ingredients}। तीखापन: {spice}।',
    unknown: 'क्षमा करें, यह हमारे मेनू में नहीं मिला।',
    which: 'आप कौन सा लेना चाहेंगे?',
  },
  kn: {
    soldOut: 'ಈಗ ಲಭ್ಯವಿಲ್ಲ. ಇವುಗಳಲ್ಲಿ ಒಂದು ಇಷ್ಟವಾಗಬಹುದು.',
    hello: 'ನಮಸ್ಕಾರ, ನಮ್ಮ ದರ್ಶಿನಿಗೆ ಸ್ವಾಗತ! ಏನು ತಿನ್ನಬಹುದು ಎಂದು ಸಲಹೆ ಕೊಡುತ್ತೇನೆ, ಯಾವುದೇ ಖಾದ್ಯದಲ್ಲಿ ಏನಿದೆ ಎಂದು ಹೇಳುತ್ತೇನೆ, ಮತ್ತು ನಿಮ್ಮ ಆರ್ಡರ್ ಅನ್ನು ಅಡುಗೆಮನೆಗೆ ಕಳುಹಿಸುತ್ತೇನೆ. ಮೊದಲು ಒಂದು ಪ್ರಶ್ನೆ: ಟೇಬಲ್‌ನಲ್ಲಿ ಯಾರಿಗಾದರೂ ಆಹಾರ ಅಲರ್ಜಿ ಇದೆಯೇ?',
    found: 'ನಮ್ಮ ಮೆನುವಿನಿಂದ ನನ್ನ ಸಲಹೆಗಳು:',
    none: 'ಕ್ಷಮಿಸಿ, ಹೊಂದುವ ಖಾದ್ಯ ಮೆನುವಿನಲ್ಲಿಲ್ಲ.',
    added: 'ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲಾಗಿದೆ: {items}.',
    removed: 'ನಿಮ್ಮ ಕಾರ್ಟ್ ನವೀಕರಿಸಲಾಗಿದೆ.',
    staff: 'ನಿಮ್ಮ ಟೇಬಲ್‌ಗೆ ಸಿಬ್ಬಂದಿಯನ್ನು ಕರೆಯಲಾಗಿದೆ.',
    confirm: 'ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಲ್ಲಿ {count} ಐಟಂಗಳು, ಒಟ್ಟು ₹{total}. ಅಡುಗೆಮನೆಗೆ ಕಳುಹಿಸಲು "ಆರ್ಡರ್ ಮಾಡಿ" ಒತ್ತಿ.',
    empty: 'ನಿಮ್ಮ ಕಾರ್ಟ್ ಖಾಲಿ. ಏನು ಬೇಕು ಹೇಳಿ.',
    status: 'ನಿಮ್ಮ ಆರ್ಡರ್: {stage}.',
    info: '{name}: {description} ಮುಖ್ಯ ಪದಾರ್ಥಗಳು: {ingredients}. ಖಾರ: {spice}.',
    unknown: 'ಕ್ಷಮಿಸಿ, ಅದು ನಮ್ಮ ಮೆನುವಿನಲ್ಲಿಲ್ಲ.',
    which: 'ಯಾವುದು ಬೇಕು?',
  },
  ta: {
    soldOut: 'இப்போது கிடைக்கவில்லை. இவற்றில் ஒன்று பிடிக்கலாம்.',
    hello: 'வணக்கம், நம்ம தர்ஷினிக்கு வரவேற்கிறோம்! என்ன சாப்பிடலாம் என்று பரிந்துரைப்பேன், எந்த உணவில் என்ன இருக்கிறது என்று சொல்வேன், உங்கள் ஆர்டரை சமையலறைக்கு அனுப்புவேன். முதலில்: மேசையில் யாருக்காவது உணவு ஒவ்வாமை உள்ளதா?',
    found: 'எங்கள் மெனுவிலிருந்து என் பரிந்துரைகள்:',
    none: 'மன்னிக்கவும், பொருத்தமான உணவு மெனுவில் இல்லை.',
    added: 'கார்ட்டில் சேர்க்கப்பட்டது: {items}.',
    removed: 'உங்கள் கார்ட் புதுப்பிக்கப்பட்டது.',
    staff: 'உங்கள் மேசைக்கு ஊழியரை அழைத்துள்ளேன்.',
    confirm: 'உங்கள் கார்ட்டில் {count} பொருட்கள், மொத்தம் ₹{total}. சமையலறைக்கு அனுப்ப "ஆர்டர் செய்" அழுத்தவும்.',
    empty: 'உங்கள் கார்ட் காலியாக உள்ளது.',
    status: 'உங்கள் ஆர்டர்: {stage}.',
    info: '{name}: {description} முக்கிய பொருட்கள்: {ingredients}. காரம்: {spice}.',
    unknown: 'மன்னிக்கவும், அது எங்கள் மெனுவில் இல்லை.',
    which: 'எது வேண்டும்?',
  },
  te: {
    soldOut: 'ఇప్పుడు అందుబాటులో లేదు. వీటిలో ఒకటి నచ్చవచ్చు.',
    hello: 'నమస్కారం, నమ్మ దర్శినికి స్వాగతం! ఏం తినాలో సూచిస్తాను, ఏ వంటకంలో ఏముందో చెబుతాను, మీ ఆర్డర్‌ను వంటగదికి పంపుతాను. ముందుగా: టేబుల్ వద్ద ఎవరికైనా ఆహార అలర్జీ ఉందా?',
    found: 'మా మెనూ నుండి నా సూచనలు:',
    none: 'క్షమించండి, సరిపోయే వంటకం మెనూలో లేదు.',
    added: 'కార్ట్‌కు జోడించబడింది: {items}.',
    removed: 'మీ కార్ట్ నవీకరించబడింది.',
    staff: 'మీ టేబుల్‌కు సిబ్బందిని పిలిచాను.',
    confirm: 'మీ కార్ట్‌లో {count} ఐటెమ్‌లు, మొత్తం ₹{total}. వంటగదికి పంపడానికి "ఆర్డర్ చేయండి" నొక్కండి.',
    empty: 'మీ కార్ట్ ఖాళీగా ఉంది.',
    status: 'మీ ఆర్డర్: {stage}.',
    info: '{name}: {description} ముఖ్య పదార్థాలు: {ingredients}. కారం: {spice}.',
    unknown: 'క్షమించండి, అది మా మెనూలో లేదు.',
    which: 'ఏది కావాలి?',
  },
  ml: {
    soldOut: 'ഇപ്പോൾ ലഭ്യമല്ല. ഇവയിൽ ഒന്ന് ഇഷ്ടപ്പെട്ടേക്കാം.',
    hello: 'നമസ്കാരം, നമ്മ ദർശിനിയിലേക്ക് സ്വാഗതം! എന്ത് കഴിക്കാം എന്ന് നിർദ്ദേശിക്കാം, ഏത് വിഭവത്തിൽ എന്തുണ്ടെന്ന് പറയാം, നിങ്ങളുടെ ഓർഡർ അടുക്കളയിലേക്ക് അയയ്ക്കാം. ആദ്യം: ടേബിളിൽ ആർക്കെങ്കിലും ഭക്ഷണ അലർജിയുണ്ടോ?',
    found: 'ഞങ്ങളുടെ മെനുവിൽ നിന്നുള്ള നിർദ്ദേശങ്ങൾ:',
    none: 'ക്ഷമിക്കണം, അനുയോജ്യമായ വിഭവം മെനുവിൽ ഇല്ല.',
    added: 'കാർട്ടിൽ ചേർത്തു: {items}.',
    removed: 'നിങ്ങളുടെ കാർട്ട് പുതുക്കി.',
    staff: 'നിങ്ങളുടെ മേശയിലേക്ക് ജീവനക്കാരനെ വിളിച്ചു.',
    confirm: 'കാർട്ടിൽ {count} ഇനങ്ങൾ, ആകെ ₹{total}. അടുക്കളയിലേക്ക് അയയ്ക്കാൻ "ഓർഡർ ചെയ്യൂ" അമർത്തൂ.',
    empty: 'നിങ്ങളുടെ കാർട്ട് ശൂന്യമാണ്.',
    status: 'നിങ്ങളുടെ ഓർഡർ: {stage}.',
    info: '{name}: {description} പ്രധാന ചേരുവകൾ: {ingredients}. എരിവ്: {spice}.',
    unknown: 'ക്ഷമിക്കണം, അത് ഞങ്ങളുടെ മെനുവിൽ ഇല്ല.',
    which: 'ഏതാണ് വേണ്ടത്?',
  },
};

export const SPICE_WORDS: Record<DinerLanguage, [string, string, string]> = {
  en: ['mild', 'medium', 'hot'],
  hi: ['हल्का', 'मध्यम', 'तीखा'],
  kn: ['ಸೌಮ್ಯ', 'ಮಧ್ಯಮ', 'ಖಾರ'],
  ta: ['மிதம்', 'நடுத்தரம்', 'காரம்'],
  te: ['తేలిక', 'మధ్యస్థం', 'కారం'],
  ml: ['മൃദു', 'ഇടത്തരം', 'എരിവ്'],
};

export const STAGE_WORDS: Record<DinerLanguage, Record<string, string>> = {
  en: { placed: 'placed', preparing: 'being prepared', ready: 'ready and on its way', served: 'served', closed: 'complete' },
  hi: { placed: 'दे दिया गया', preparing: 'तैयार हो रहा है', ready: 'तैयार है, आ रहा है', served: 'परोसा गया', closed: 'पूरा हुआ' },
  kn: { placed: 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ', preparing: 'ತಯಾರಾಗುತ್ತಿದೆ', ready: 'ಸಿದ್ಧವಾಗಿದೆ', served: 'ಬಡಿಸಲಾಗಿದೆ', closed: 'ಪೂರ್ಣಗೊಂಡಿದೆ' },
  ta: { placed: 'பெறப்பட்டது', preparing: 'தயாராகிறது', ready: 'தயார்', served: 'பரிமாறப்பட்டது', closed: 'முடிந்தது' },
  te: { placed: 'స్వీకరించబడింది', preparing: 'తయారవుతోంది', ready: 'సిద్ధంగా ఉంది', served: 'వడ్డించబడింది', closed: 'పూర్తయింది' },
  ml: { placed: 'സ്വീകരിച്ചു', preparing: 'തയ്യാറാകുന്നു', ready: 'തയ്യാർ', served: 'വിളമ്പി', closed: 'പൂർത്തിയായി' },
};

export const DEFAULT_SUGGESTIONS: Record<DinerLanguage, string[]> = {
  en: ['Recommend something vegetarian', 'Food under ₹150', 'Mild dishes', 'Best Karnataka food'],
  hi: ['शाकाहारी सुझाव दें', '₹150 से कम', 'हल्के मसालेदार व्यंजन', 'कर्नाटक के पारंपरिक व्यंजन'],
  kn: ['ಸಸ್ಯಾಹಾರಿ ಸಲಹೆ', '₹150 ಒಳಗೆ', 'ಕಡಿಮೆ ಖಾರ', 'ಕರ್ನಾಟಕದ ಖಾದ್ಯಗಳು'],
  ta: ['சைவ பரிந்துரை', '₹150க்குள்', 'காரம் குறைவு', 'கர்நாடக உணவு'],
  te: ['శాకాహార సూచన', '₹150 లోపు', 'తక్కువ కారం', 'కర్ణాటక వంటకాలు'],
  ml: ['വെജിറ്റേറിയൻ നിർദ്ദേശം', '₹150ന് താഴെ', 'എരിവ് കുറഞ്ഞവ', 'കർണാടക വിഭവങ്ങൾ'],
};

export function say(lang: DinerLanguage, key: Key, vars: Record<string, string | number> = {}) {
  const template = S[lang]?.[key] ?? S.en[key];
  const merged: Record<string, string | number> = { ...vars };
  if (key === 'confirm') {
    const count = Number(vars.count ?? 0);
    merged.itemsLabel = count === 1 ? 'item' : 'items';
    if (typeof vars.total === 'number') {
      merged.total = vars.total.toLocaleString('en-IN');
    }
  }
  return template.replace(/\{(\w+)\}/g, (_, k) => String(merged[k] ?? ''));
}
