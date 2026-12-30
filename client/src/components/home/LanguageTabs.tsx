import { useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { Check, Volume2 } from 'lucide-react';
import { DINER_LANGUAGES, DINER_LANGUAGE_INFO, type DinerLanguage } from '@smartdine/shared';
import { STRINGS } from '../../diner/i18n';
import { SteelPlate } from '../ui/SteelPlate';
import { TypedText, useTyped } from './ScrollType';
import { useMedia } from './SectionStories';

/** One diner question and the assistant's answer, as it reads in each language. Dish names stay in English, as on the menu. */
const SAMPLE: Record<DinerLanguage, { q: string; a: string }> = {
  en: { q: 'Something mild, and no nuts please.', a: 'Try Idli Vada: soft idlis and a crisp vada with sambar. There are no nuts in it, and it is mild.' },
  hi: { q: 'कुछ हल्का चाहिए, और नट्स नहीं।', a: 'Idli Vada लीजिए: नरम इडली और कुरकुरा वड़ा, सांबर के साथ। इसमें नट्स नहीं हैं, और यह हल्का है।' },
  kn: { q: 'ಖಾರ ಕಡಿಮೆ ಇರುವುದು ಬೇಕು, ಬೀಜಗಳು ಬೇಡ.', a: 'Idli Vada ತಗೊಳ್ಳಿ: ಮೃದುವಾದ ಇಡ್ಲಿ, ಗರಿಗರಿ ವಡೆ, ಸಾಂಬಾರ್ ಜೊತೆ. ಇದರಲ್ಲಿ ಬೀಜಗಳಿಲ್ಲ, ಖಾರವೂ ಕಡಿಮೆ.' },
  ta: { q: 'காரம் குறைவாக வேண்டும், கொட்டைகள் வேண்டாம்.', a: 'Idli Vada சாப்பிடுங்கள்: மென்மையான இட்லி, மொறுமொறு வடை, சாம்பாருடன். இதில் கொட்டைகள் இல்லை, காரமும் குறைவு.' },
  te: { q: 'కారం తక్కువగా ఉండాలి, గింజలు వద్దు.', a: 'Idli Vada తీసుకోండి: మెత్తని ఇడ్లీ, కరకరలాడే వడ, సాంబార్‌తో. ఇందులో గింజలు లేవు, కారం కూడా తక్కువ.' },
  ml: { q: 'എരിവ് കുറഞ്ഞത് വേണം, നട്സ് വേണ്ട.', a: 'Idli Vada കഴിക്കൂ: മൃദുവായ ഇഡ്ഡലി, മൊരിഞ്ഞ വട, സാമ്പാറിനൊപ്പം. ഇതിൽ നട്സ് ഇല്ല, എരിവും കുറവ്.' },
};

/*
 * Six languages, one kitchen ticket. On wide screens the section pins and scrolling walks
 * down the price board one language at a time; on phones the board advances as it passes.
 * For each language the diner's question types itself in, the reply follows, and the kitchen
 * ticket below stays the same English slip: only the stamp saying where it came from changes.
 * Tapping or hovering a language still picks it.
 */
export function LanguageStory({ title }: { title: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const wide = useMedia('(min-width: 1024px)');
  const pinned = useScroll({ target: section, offset: ['start start', 'end end'] }).scrollYProgress;
  const passing = useScroll({ target: section, offset: ['start 0.65', 'end 0.55'] }).scrollYProgress;
  const p = wide ? pinned : passing;
  const [scrolled, setScrolled] = useState(0);
  const [picked, setPicked] = useState<DinerLanguage | null>(null);
  const [seen, setSeen] = useState<Set<DinerLanguage>>(() => new Set([DINER_LANGUAGES[0]]));
  const last = useRef(0);
  const visit = (l: DinerLanguage) => setSeen((s) => (s.has(l) ? s : new Set(s).add(l)));
  useMotionValueEvent(p, 'change', (v) => {
    const i = Math.min(DINER_LANGUAGES.length - 1, Math.max(0, Math.floor(v * DINER_LANGUAGES.length)));
    if (i === last.current) return;
    last.current = i;
    // Scrolling on to another language takes over from a tap
    setPicked(null);
    setScrolled(i);
    visit(DINER_LANGUAGES[i]);
  });
  const lang = picked ?? DINER_LANGUAGES[scrolled];
  const pick = (l: DinerLanguage) => {
    setPicked(l);
    visit(l);
  };

  return (
    <section ref={section} data-tone="steel" className="relative lg:h-[340vh]">
      <div className="lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:items-center">
        <div className="mx-auto w-full max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32 lg:py-0 lg:pt-10">
          {title}
          <div className="mt-12 grid items-center gap-8 lg:mt-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
            <Board lang={lang} p={p} onPick={pick} />
            <Panel lang={lang} seen={seen} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** The price board, used as the language picker; the dotted leader fills while its language plays */
function Board({ lang, p, onPick }: { lang: DinerLanguage; p: MotionValue<number>; onPick: (l: DinerLanguage) => void }) {
  return (
    <div role="tablist" aria-label="Languages" className="flex flex-col">
      {DINER_LANGUAGES.map((l, i) => (
        <BoardRow key={l} l={l} i={i} on={l === lang} p={p} onPick={onPick} />
      ))}
    </div>
  );
}

function BoardRow({ l, i, on, p, onPick }: { l: DinerLanguage; i: number; on: boolean; p: MotionValue<number>; onPick: (l: DinerLanguage) => void }) {
  const fill = useTransform(p, (v) => Math.min(1, Math.max(0, v * DINER_LANGUAGES.length - i)));
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      aria-controls="lang-sample"
      lang={l}
      onClick={() => onPick(l)}
      onMouseEnter={() => onPick(l)}
      className="group flex items-baseline gap-3 rounded-2xl px-3 py-1 text-left focus-visible:outline-2 focus-visible:outline-turmeric-deep"
    >
      <motion.span
        animate={{ paddingLeft: on ? 10 : 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        className={`text-[clamp(1.7rem,3.7vw,2.75rem)] leading-[1.14] font-bold transition-colors duration-300 ${on ? 'text-ink' : 'text-ink/22 group-hover:text-ink/45'}`}
      >
        {STRINGS[l].greeting}
      </motion.span>
      <span aria-hidden="true" className="relative mb-2.5 min-w-6 flex-1">
        <span className="block border-b-[3px] border-dotted border-ink/12" />
        <motion.span style={{ scaleX: fill }} className="absolute inset-x-0 bottom-0 block origin-left border-b-[3px] border-dotted border-turmeric-deep" />
      </span>
      <span className={`shrink-0 font-semibold transition-colors ${on ? 'text-ink' : 'text-ink-3'}`}>{DINER_LANGUAGE_INFO[l].name}</span>
    </button>
  );
}

function Panel({ lang, seen }: { lang: DinerLanguage; seen: Set<DinerLanguage> }) {
  return (
    <div id="lang-sample" role="tabpanel" className="kolam-wall relative overflow-hidden rounded-[32px] p-5 text-chalk sm:p-7">
      <AnimatePresence mode="wait" initial={false}>
        <Conversation key={lang} lang={lang} />
      </AnimatePresence>
      <KitchenSlip lang={lang} seen={seen} />
    </div>
  );
}

/** The question types itself in; the reply and the dish follow once it is asked */
function Conversation({ lang }: { lang: DinerLanguage }) {
  const s = SAMPLE[lang];
  const reduce = useReducedMotion();
  const n = useTyped(s.q, true, Boolean(reduce), 1.5);
  const asked = n >= s.q.length;
  return (
    <motion.div lang={lang} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="flex min-h-[15rem] flex-col gap-3.5">
      <p className="max-w-[88%] self-end rounded-[22px] rounded-br-md bg-paper px-4 py-2.5 text-lg leading-snug text-ink">
        <span className="sr-only">{s.q}</span>
        <span aria-hidden="true">
          <TypedText text={s.q} n={n} />
        </span>
      </p>
      <motion.div initial={false} animate={asked ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="flex gap-3">
        <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf text-paper">
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          {asked && <span aria-hidden="true" className="speaker-ring absolute inset-0 rounded-full ring-2 ring-leaf" />}
        </span>
        <p className="text-[1.05rem] leading-relaxed">{s.a}</p>
      </motion.div>
      <motion.div
        initial={false}
        animate={asked ? { opacity: 1, x: 0 } : { opacity: 0, x: 24 }}
        transition={{ duration: 0.4, delay: asked ? 0.25 : 0, ease: [0.22, 1, 0.36, 1] }}
        className="ml-12 flex items-center gap-4 rounded-[22px] bg-chalk/8 p-2.5 ring-1 ring-chalk/15"
      >
        <SteelPlate menuItemId="idli_vada" name="Idli Vada" size={64} />
        <div>
          <p className="font-bold">Idli Vada</p>
          <p className="text-sm text-chalk-muted tnum">₹75, mild. No listed allergens.</p>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** What the kitchen gets: the same English ticket whatever was spoken; only the stamp changes */
function KitchenSlip({ lang, seen }: { lang: DinerLanguage; seen: Set<DinerLanguage> }) {
  return (
    <div className="mt-5 border-t border-dashed border-chalk/20 pt-4">
      <div className="flex items-start gap-4">
        <div className="relative w-[min(100%,17rem)] shrink-0 rotate-[-1.5deg] rounded-md bg-[#FFFDF6] px-4 py-3 text-ink shadow-slip">
          <p className="flex justify-between text-xs font-semibold text-ink-3">
            <span>Kitchen ticket</span>
            <span className="tnum">Table 4</span>
          </p>
          <p className="mt-1.5 font-bold">1 × Idli Vada</p>
          <p className="text-sm font-bold text-kumkum">Mild. No nuts.</p>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={lang}
              lang={lang}
              initial={{ opacity: 0, scale: 1.8, rotate: -4 }}
              animate={{ opacity: 1, scale: 1, rotate: -10 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className="absolute -right-3 -bottom-3 rounded-md border-[2.5px] border-double border-leaf bg-[#FFFDF6]/80 px-2 py-0.5 text-sm font-bold text-leaf mix-blend-multiply"
            >
              from {DINER_LANGUAGE_INFO[lang].name}
            </motion.span>
          </AnimatePresence>
        </div>
        {/* Every language reaches the kitchen as this one ticket */}
        <ul aria-label="Languages sent to the kitchen so far" className="hidden flex-wrap gap-1.5 sm:flex">
          {DINER_LANGUAGES.map((l) => {
            const done = seen.has(l);
            return (
              <li
                key={l}
                lang={l}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold transition-colors duration-300 ${done ? 'bg-leaf text-paper' : 'bg-chalk/8 text-chalk-muted'}`}
              >
                {done && <Check className="h-3 w-3" aria-hidden="true" />}
                {DINER_LANGUAGE_INFO[l].name}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
