import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Volume2 } from 'lucide-react';
import { DINER_LANGUAGES, DINER_LANGUAGE_INFO, type DinerLanguage } from '@smartdine/shared';
import { STRINGS } from '../../diner/i18n';
import { SteelPlate } from '../ui/SteelPlate';

/** One diner question and the assistant's answer, as it reads in each language. Dish names stay in English, as on the menu. */
const SAMPLE: Record<DinerLanguage, { q: string; a: string }> = {
  en: { q: 'Something mild, and no nuts please.', a: 'Try Idli Vada: soft idlis and a crisp vada with sambar. There are no nuts in it, and it is mild.' },
  hi: { q: 'कुछ हल्का चाहिए, और नट्स नहीं।', a: 'Idli Vada लीजिए: नरम इडली और कुरकुरा वड़ा, सांबर के साथ। इसमें नट्स नहीं हैं, और यह हल्का है।' },
  kn: { q: 'ಖಾರ ಕಡಿಮೆ ಇರುವುದು ಬೇಕು, ಬೀಜಗಳು ಬೇಡ.', a: 'Idli Vada ತಗೊಳ್ಳಿ: ಮೃದುವಾದ ಇಡ್ಲಿ, ಗರಿಗರಿ ವಡೆ, ಸಾಂಬಾರ್ ಜೊತೆ. ಇದರಲ್ಲಿ ಬೀಜಗಳಿಲ್ಲ, ಖಾರವೂ ಕಡಿಮೆ.' },
  ta: { q: 'காரம் குறைவாக வேண்டும், கொட்டைகள் வேண்டாம்.', a: 'Idli Vada சாப்பிடுங்கள்: மென்மையான இட்லி, மொறுமொறு வடை, சாம்பாருடன். இதில் கொட்டைகள் இல்லை, காரமும் குறைவு.' },
  te: { q: 'కారం తక్కువగా ఉండాలి, గింజలు వద్దు.', a: 'Idli Vada తీసుకోండి: మెత్తని ఇడ్లీ, కరకరలాడే వడ, సాంబార్‌తో. ఇందులో గింజలు లేవు, కారం కూడా తక్కువ.' },
  ml: { q: 'എരിവ് കുറഞ്ഞത് വേണം, നട്സ് വേണ്ട.', a: 'Idli Vada കഴിക്കൂ: മൃദുവായ ഇഡ്ഡലി, മൊരിഞ്ഞ വട, സാമ്പാറിനൊപ്പം. ഇതിൽ നട്സ് ഇല്ല, എരിവും കുറവ്.' },
};

export function LanguageTabs() {
  const [lang, setLang] = useState<DinerLanguage>('kn');
  const s = SAMPLE[lang];
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
      {/* The price board, used as the language picker */}
      <div role="tablist" aria-label="Languages" className="flex flex-col">
        {DINER_LANGUAGES.map((l) => {
          const on = l === lang;
          return (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="lang-sample"
              lang={l}
              onClick={() => setLang(l)}
              onMouseEnter={() => setLang(l)}
              className="group flex items-baseline gap-3 rounded-2xl px-3 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-turmeric-deep"
            >
              <span className={`text-[clamp(1.9rem,4.4vw,3.1rem)] leading-[1.12] font-bold transition-colors duration-200 ${on ? 'text-ink' : 'text-ink/25 group-hover:text-ink/50'}`}>
                {STRINGS[l].greeting}
              </span>
              <span aria-hidden="true" className={`mb-2.5 min-w-6 flex-1 border-b-[3px] border-dotted transition-colors ${on ? 'border-turmeric-deep' : 'border-ink/12'}`} />
              <span className={`shrink-0 font-semibold transition-colors ${on ? 'text-ink' : 'text-ink-3'}`}>{DINER_LANGUAGE_INFO[l].name}</span>
            </button>
          );
        })}
      </div>

      <div id="lang-sample" role="tabpanel" className="kolam-wall relative min-h-[23rem] overflow-hidden rounded-[32px] p-6 text-chalk sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={lang}
            lang={lang}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col gap-4"
          >
            <p className="max-w-[85%] self-end rounded-[22px] rounded-br-md bg-paper px-4 py-3 text-lg leading-snug text-ink">{s.q}</p>
            <div className="flex gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf text-paper">
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-lg leading-relaxed">{s.a}</p>
            </div>
            <div className="ml-12 flex items-center gap-4 rounded-[24px] bg-chalk/8 p-3 ring-1 ring-chalk/15">
              <SteelPlate menuItemId="idli_vada" name="Idli Vada" size={88} />
              <div>
                <p className="text-lg font-bold">Idli Vada</p>
                <p className="text-chalk-muted tnum">₹75, mild</p>
                <p className="mt-1 text-sm text-chalk-muted">No listed allergens. Has onion.</p>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
