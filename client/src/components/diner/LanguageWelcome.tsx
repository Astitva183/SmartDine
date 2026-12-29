import { motion, useReducedMotion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { DINER_LANGUAGES, DINER_LANGUAGE_INFO, type DinerLanguage } from '@smartdine/shared';
import { STRINGS, fill, timeGreeting } from '../../diner/i18n';
import { SteelPlate } from '../ui/SteelPlate';
import { LiveBackdrop } from '../ui/LiveBackdrop';

/** Plates set along the bottom of the welcome wall: [dish, size, left %, bottom px, tilt] */
const SPREAD: Array<[string, string, number, number, number, number]> = [
  ['kesari_bath', 'Kesari Bath', 118, -6, -34, -8],
  ['masala_dosa', 'Masala Dosa', 168, 20, -58, 4],
  ['filter_coffee', 'Filter Coffee', 104, 52, -18, -6],
  ['idli_vada', 'Idli Vada', 150, 70, -50, 10],
];

/**
 * The first screen after scanning the table QR: the painted green wall of a darshini.
 * A plain welcome for the time of day, then six greetings in their own scripts set
 * like the chalk price board (greeting, dotted leader, language). Tapping one opens
 * the table in that language. Plates from the kitchen sit along the bottom.
 */
export function LanguageWelcome({
  restaurant,
  tableNumber,
  busy,
  error,
  onPick,
}: {
  restaurant: string;
  tableNumber: number;
  busy: DinerLanguage | null;
  error: string | null;
  onPick: (lang: DinerLanguage) => void;
}) {
  const reduce = useReducedMotion();
  const en = STRINGS.en;

  return (
    <div className="relative isolate flex min-h-[100dvh] flex-col overflow-hidden text-chalk">
      <LiveBackdrop scene="welcome" />
      <div className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <header className="flex items-center justify-between gap-4">
          <div>
            <p lang="kn" className="text-sm font-semibold text-turmeric">ನಮ್ಮ ದರ್ಶಿನಿ</p>
            <p className="font-wide text-lg leading-tight font-bold tracking-tight">{restaurant}</p>
          </div>
          <p className="rounded-full bg-turmeric px-3.5 py-1.5 text-sm font-bold text-ink tnum">Table {tableNumber}</p>
        </header>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="mt-9"
        >
          <h1 className="font-wide text-[2.15rem] leading-[1.05] font-bold">{timeGreeting('en')}.</h1>
          <p className="mt-2 text-lg text-chalk-muted">{fill(en.tableReady, { n: tableNumber })}. {en.pickLanguage}.</p>
        </motion.div>

        <ul className="mt-6 flex flex-col" aria-label="Choose your language">
          {DINER_LANGUAGES.map((lang, i) => (
            <motion.li
              key={lang}
              initial={reduce ? false : { clipPath: 'inset(0 100% 0 0)', opacity: 0.4 }}
              animate={{ clipPath: 'inset(0 0% 0 0)', opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.25 + i * 0.1, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                type="button"
                lang={lang}
                disabled={busy !== null}
                onClick={() => onPick(lang)}
                className="group -mx-2 flex w-[calc(100%+1rem)] items-baseline gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-chalk/8 focus-visible:bg-chalk/10 focus-visible:outline-2 focus-visible:outline-turmeric disabled:opacity-60"
              >
                <span className="text-[clamp(1.85rem,9vw,2.6rem)] leading-[1.1] font-bold text-chalk transition-[font-variation-settings] duration-300 group-hover:[font-variation-settings:'wdth'_118]">
                  {STRINGS[lang].greeting}
                </span>
                <span aria-hidden="true" className="mb-2 min-w-6 flex-1 border-b-[3px] border-dotted border-turmeric/45" />
                <span className="flex shrink-0 items-center gap-2 text-base font-semibold text-chalk-muted group-hover:text-chalk">
                  {busy === lang && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {DINER_LANGUAGE_INFO[lang].name}
                </span>
              </button>
            </motion.li>
          ))}
        </ul>

        {error && (
          <p role="alert" className="mt-4 rounded-2xl bg-kumkum px-4 py-3 font-semibold text-paper">
            {error}
          </p>
        )}

        <p className="mt-5 max-w-[22rem] pb-[13.5rem] text-sm leading-relaxed text-chalk-muted">
          Ask about any dish by voice or text, tell us your allergies once, and call a person whenever you like.
        </p>
      </div>

      {/* Plates from the kitchen along the bottom edge */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0 mx-auto h-52 max-w-md">
        {SPREAD.map(([id, name, size, left, bottom, tilt], i) => (
          <motion.span
            key={id}
            className="absolute"
            style={{ left: `${left}%`, bottom, marginLeft: -size / 2 }}
            initial={reduce ? false : { y: 90, opacity: 0, rotate: tilt - 14 }}
            animate={{ y: 0, opacity: 1, rotate: tilt }}
            transition={{ type: 'spring', stiffness: 120, damping: 18, delay: 0.75 + i * 0.12 }}
          >
            <SteelPlate menuItemId={id} name={name} size={size} />
          </motion.span>
        ))}
      </div>
    </div>
  );
}
