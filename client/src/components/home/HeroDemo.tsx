import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, ShieldAlert, Sparkles } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import { AcousticMotionGraphic, SignalFlowTrack } from '../ui/MotionPrimitives';

type Role = 'qty' | 'dish' | 'diet' | 'pref' | null;

/** A real code-mixed order: Kannada numbers, English dishes, Hindi connectors. */
const SPOKEN: Array<{ text: string; role: Role }> = [
  { text: 'Ondu', role: 'qty' },
  { text: 'masala dose,', role: 'dish' },
  { text: 'no onion,', role: 'diet' },
  { text: 'eradu', role: 'qty' },
  { text: 'idli,', role: 'dish' },
  { text: 'aur', role: null },
  { text: 'do', role: 'qty' },
  { text: 'chai,', role: 'dish' },
  { text: 'sugar kam', role: 'pref' },
];

const LINES: Array<{ qty: number; name: string; mods: Array<{ label: string; dietary?: boolean }> }> = [
  { qty: 1, name: 'Masala Dosa', mods: [{ label: 'no onion', dietary: true }] },
  { qty: 2, name: 'Idli', mods: [] },
  { qty: 2, name: 'Tea', mods: [{ label: 'less sugar' }] },
];

const WORD_MS = 230;
const HIGHLIGHT_AT = SPOKEN.length + 1;
const LINES_START = HIGHLIGHT_AT + 2;
const FINAL_STEP = LINES_START + LINES.length;

const ROLE_CLASS: Record<Exclude<Role, null>, string> = {
  qty: 'bg-turmeric text-ink shadow-[0_2px_10px_-2px_rgba(244,180,0,0.55)]',
  dish: 'text-ink underline decoration-[3px] decoration-leaf underline-offset-[6px]',
  diet: 'bg-kumkum text-white shadow-[0_2px_10px_-2px_rgba(200,36,58,0.5)]',
  pref: 'text-ink underline decoration-[3px] decoration-ink-3 decoration-dotted underline-offset-[6px]',
};

/**
 * The home page's orchestrated showcase: an order is "spoken", acoustic bars dance,
 * the parts the app understood light up, and the kitchen ticket assembles itself on the rail.
 */
export function HeroDemo() {
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState(reduceMotion ? FINAL_STEP : 0);
  const timer = useRef<number | null>(null);

  const play = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (reduceMotion) {
      setStep(FINAL_STEP);
      return;
    }
    setStep(0);
    let s = 0;
    const tick = () => {
      s += 1;
      setStep(s);
      if (s < FINAL_STEP) {
        const delay = s < SPOKEN.length ? WORD_MS : s === SPOKEN.length ? 600 : 420;
        timer.current = window.setTimeout(tick, delay);
      }
    };
    timer.current = window.setTimeout(tick, 700);
  }, [reduceMotion]);

  useEffect(() => {
    play();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [play]);

  const highlighted = step >= HIGHLIGHT_AT;
  const listening = step > 0 && step < SPOKEN.length;
  const linesShown = Math.max(0, step - LINES_START + 1);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      className="glass-paper relative overflow-hidden rounded-[36px] p-6 ring-1 ring-steel-3/80 sm:p-10"
    >
      {/* Subtle decorative corner glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-turmeric/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-leaf/12 blur-3xl"
      />

      {/* Top telemetry bar */}
      <div className="relative mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-steel-3/70 pb-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-turmeric shadow-sm">
            <Mic className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-ink-3 uppercase">Live Floor Simulation</p>
            <p className="text-sm font-semibold text-ink">
              {listening ? 'Capturing Kannada + Hindi + English…' : highlighted ? 'Parsed & grounded against menu' : 'Table 4 · Waiter handheld'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full bg-steel/90 px-3.5 py-1.5 ring-1 ring-steel-3/70 sm:flex">
            <Sparkles className="h-3.5 w-3.5 text-turmeric-deep" aria-hidden="true" />
            <span className="text-xs font-semibold text-ink-2">
              {linesShown > 0 ? 'Synced to Kitchen Rail' : 'Listening to floor audio'}
            </span>
          </div>
          {listening && !reduceMotion ? (
            <AcousticMotionGraphic className="rounded-full bg-ink px-3 py-1.5" />
          ) : (
            <span className="rounded-full bg-leaf-tint px-3 py-1 text-xs font-bold text-leaf-deep">
              {highlighted ? '3 lines verified' : 'Standby'}
            </span>
          )}
        </div>
      </div>

      <div className="relative grid items-start gap-10 lg:grid-cols-[1.2fr_auto_1fr] lg:gap-8">
        {/* What the waiter said */}
        <div>
          <div className="flex items-center gap-3 text-ink-2">
            <span className="relative flex h-3 w-3">
              {listening && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-turmeric opacity-70" />
              )}
              <span className={`relative inline-flex h-3 w-3 rounded-full ${listening ? 'bg-turmeric' : 'bg-leaf'}`} />
            </span>
            <span className="font-semibold">
              {listening ? 'Waiter is speaking' : highlighted ? 'What SmartDine understood' : 'Waiter at table 4'}
            </span>
          </div>

          <p
            className="mt-5 min-h-[9.5rem] text-[clamp(1.8rem,3.8vw,2.95rem)] leading-[1.24] font-medium text-ink"
            aria-label={SPOKEN.map((w) => w.text).join(' ')}
          >
            <span aria-hidden="true">
              {SPOKEN.map((word, i) => (
                <motion.span
                  key={i}
                  initial={false}
                  animate={{
                    opacity: step > i ? 1 : 0,
                    y: step > i ? 0 : 10,
                    filter: step > i ? 'blur(0px)' : 'blur(6px)',
                  }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="mr-[0.28em] inline-block"
                >
                  <span
                    className={`rounded-lg px-1.5 py-0.5 transition-[background-color,color,text-decoration-color,box-shadow] duration-500 ${
                      highlighted && word.role ? ROLE_CLASS[word.role] : 'decoration-transparent'
                    }`}
                    style={{ transitionDelay: highlighted ? `${i * 45}ms` : '0ms' }}
                  >
                    {word.text}
                  </span>
                </motion.span>
              ))}
              {listening && (
                <motion.span
                  className="ml-1 inline-block h-[0.9em] w-[3px] translate-y-[0.12em] rounded-full bg-turmeric"
                  animate={{ opacity: [1, 0, 1] }}
                  transition={{ duration: 0.85, repeat: Infinity }}
                />
              )}
            </span>
          </p>

          <AnimatePresence>
            {highlighted && (
              <motion.dl
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SD_MOTION.card}
                className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 rounded-2xl bg-steel/70 px-4 py-3 text-sm font-medium text-ink-2 ring-1 ring-steel-3/60"
              >
                <div className="flex items-center gap-2">
                  <dt className="h-3 w-3 rounded-sm bg-turmeric" aria-hidden="true" />
                  <dd>Quantities (Kannada / Hindi)</dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="h-[3px] w-4 bg-leaf" aria-hidden="true" />
                  <dd>Menu-matched dishes</dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="h-3 w-3 rounded-sm bg-kumkum" aria-hidden="true" />
                  <dd>Dietary guardrails</dd>
                </div>
              </motion.dl>
            )}
          </AnimatePresence>
        </div>

        {/* Flowing connector between Voice and Kitchen */}
        <div className="hidden h-full flex-col items-center justify-center pt-16 lg:flex">
          <SignalFlowTrack className="w-16" />
          <span className="mt-2 text-[0.65rem] font-bold tracking-[0.18em] text-ink-3 uppercase">
            KOT Sync
          </span>
        </div>

        {/* What the kitchen receives */}
        <div className="relative pt-2">
          <div className="steel-brushed h-3.5 rounded-full shadow-[0_3px_10px_rgba(15,42,29,0.28)]" aria-hidden="true" />
          <motion.div
            initial={{ rotate: -5, y: -12, opacity: 0 }}
            animate={{ rotate: 0, y: 0, opacity: 1 }}
            transition={{ ...SD_MOTION.swing, delay: 0.2 }}
            style={{ transformOrigin: '50% 0%', filter: 'drop-shadow(0 18px 22px rgba(15,42,29,0.25))' }}
            className="relative mx-auto -mt-1.5 max-w-sm"
          >
            <div
              className="steel-brushed absolute top-[-6px] left-1/2 z-10 h-6 w-16 -translate-x-1/2 rounded-b-md rounded-t-sm"
              aria-hidden="true"
            />
            <div className="perforated min-h-[19.5rem] bg-paper pb-8 ring-1 ring-steel-3/70">
              <div className="flex items-baseline justify-between bg-steel-2 px-5 pt-6 pb-3">
                <span className="font-wide text-[1.7rem] leading-none font-bold">Table 4</span>
                <span className="font-wide text-xl font-bold tnum text-ink-2">00:00</span>
              </div>
              <ul className="px-5">
                {LINES.map((line, i) => (
                  <AnimatePresence key={line.name}>
                    {linesShown > i && (
                      <motion.li
                        initial={{ opacity: 0, x: -24, height: 0 }}
                        animate={{ opacity: 1, x: 0, height: 'auto' }}
                        transition={SD_MOTION.card}
                        className="overflow-hidden border-b border-dashed border-steel-3 last:border-b-0"
                      >
                        <div className="py-3">
                          <p className="flex items-baseline gap-2.5">
                            <span className="font-wide text-2xl font-bold tnum">
                              {line.qty}
                              <span className="text-ink-3">×</span>
                            </span>
                            <span className="font-cond text-[1.55rem] leading-none font-bold">{line.name}</span>
                          </p>
                          {line.mods.length > 0 && (
                            <div className="mt-2 flex gap-1.5">
                              {line.mods.map((m) => (
                                <motion.span
                                  key={m.label}
                                  initial={{ scale: 1.5, opacity: 0, rotate: -6 }}
                                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                                  transition={{ type: 'spring', stiffness: 520, damping: 20, delay: 0.25 }}
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold ring-1 ring-inset ${
                                    m.dietary ? 'bg-kumkum text-white ring-kumkum-deep' : 'text-ink ring-ink/25'
                                  }`}
                                >
                                  {m.dietary && <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                                  {m.label}
                                </motion.span>
                              ))}
                            </div>
                          )}
                        </div>
                      </motion.li>
                    )}
                  </AnimatePresence>
                ))}
              </ul>
            </div>
          </motion.div>

          <AnimatePresence>
            {step >= FINAL_STEP && !reduceMotion && (
              <motion.button
                type="button"
                onClick={play}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                className="mx-auto mt-5 flex min-h-10 items-center gap-2 rounded-full bg-steel px-4 py-1.5 text-sm font-semibold text-ink-2 ring-1 ring-steel-3 transition-colors hover:bg-turmeric hover:text-ink hover:ring-turmeric"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Replay demo
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
