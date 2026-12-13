import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { Check, Mic, RotateCcw, ShieldCheck, Volume2 } from 'lucide-react';
import { SteelPlate } from '../ui/SteelPlate';

/**
 * The hero: one order, start to finish, on a diner's phone. Kannada is spoken, the
 * words are understood as dishes, the cashew allergy is checked, and the kitchen
 * ticket prints out below the phone. Runs once; Replay runs it again.
 */
export const LIVE_STEPS = [
  { at: 0.5, label: 'Sarvam hears the diner in Kannada' },
  { at: 3.9, label: 'Gemini turns the words into dishes' },
  { at: 5.2, label: 'The server checks every dish for cashew' },
  { at: 6.9, label: 'The kitchen gets the ticket, the diner hears back' },
] as const;

const SAID = 'ಎರಡು ಮಸಾಲೆ ದೋಸೆ, ಒಂದು ಫಿಲ್ಟರ್ ಕಾಫಿ. ನನಗೆ ಗೋಡಂಬಿ ಅಲರ್ಜಿ.'.split(' ');
const GLOSS = 'Two masala dosa, one filter coffee. I am allergic to cashew.';
const REPLY = 'ಸರಿ! ಆರ್ಡರ್ ಅಡುಗೆಮನೆಗೆ ಹೋಗಿದೆ, ಸುಮಾರು 8 ನಿಮಿಷ.';
const END = 9.4;

function useClock(run: number, start: boolean) {
  const reduce = useReducedMotion();
  const [t, setT] = useState(reduce ? END : 0);
  useEffect(() => {
    if (reduce) {
      setT(END);
      return;
    }
    if (!start) return;
    setT(0);
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const s = (now - t0) / 1000;
      setT(Math.min(s, END));
      if (s < END) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, start, reduce]);
  return t;
}

export function activeStep(t: number) {
  let i = -1;
  LIVE_STEPS.forEach((s, k) => {
    if (t >= s.at) i = k;
  });
  return i;
}

export function LiveOrder({ start, onTime }: { start: boolean; onTime?: (t: number) => void }) {
  const [run, setRun] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.55 });
  const t = useClock(run, start && inView);
  useEffect(() => onTime?.(t), [t, onTime]);

  const listening = t >= 0.5 && t < 3.6;
  const words = Math.max(0, Math.min(SAID.length, Math.floor((t - 0.9) / 0.32)));
  const show = (at: number) => t >= at;
  const checked = t >= 5.9;
  const pressed = t >= 6.5 && t < 6.8;

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[22rem] pb-48">
      {/* Kitchen ticket, printed out from under the phone */}
      <motion.div
        aria-hidden={!show(6.9)}
        initial={false}
        animate={show(6.9) ? { y: 0, opacity: 1, rotate: 4 } : { y: -120, opacity: 0, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 70, damping: 15 }}
        className="receipt-edges absolute right-[-1rem] bottom-0 z-20 w-56 bg-paper px-4 pt-5 pb-6 text-ink shadow-[0_24px_40px_-16px_rgba(0,0,0,0.6)] sm:right-[-3.5rem]"
      >
        <p className="flex justify-between text-xs font-semibold text-ink-3">
          <span>SD-04-2193</span>
          <span className="tnum">12:41</span>
        </p>
        <p className="font-wide mt-1 text-xl font-bold">Table 4</p>
        <p className="mt-2 flex justify-between border-t border-dashed border-ink/30 pt-2 font-semibold"><span>2 Masala Dosa</span></p>
        <p className="flex justify-between font-semibold"><span>1 Filter Coffee</span></p>
        <p className="mt-2 rounded-lg bg-kumkum-tint px-2 py-1 text-sm font-bold text-kumkum-deep">Allergy: cashew (tree nuts)</p>
        <p className="mt-2 text-xs text-ink-3">Ordered by the diner, in Kannada</p>
      </motion.div>

      {/* The phone */}
      <div className="relative z-10 overflow-hidden rounded-[2.6rem] bg-ink p-2.5 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.75)]">
        <div className="table-canvas relative flex h-[34rem] flex-col overflow-hidden rounded-[2.1rem] text-ink">
          <div className="kolam-wall flex items-center justify-between px-4 pt-5 pb-3 text-chalk">
            <div>
              <p className="font-wide text-sm leading-tight font-bold">Namma Darshini</p>
              <p lang="kn" className="text-xs text-chalk-muted">ಟೇಬಲ್ 4</p>
            </div>
            <span lang="kn" className="rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-chalk/30">ಕನ್ನಡ</span>
          </div>

          <div className="flex flex-1 flex-col gap-2.5 p-3">
            <AnimatePresence>
              {words > 0 && (
                <motion.div key="said" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="self-end text-right">
                  <p lang="kn" className="inline-block max-w-[16rem] rounded-[18px] rounded-br-md bg-ink px-3.5 py-2 text-left text-[0.95rem] leading-snug text-steel">
                    {SAID.slice(0, words).join(' ')}
                    {words < SAID.length && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-turmeric" />}
                  </p>
                  {show(3.4) && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1 text-[0.7rem] text-ink-3">
                      {GLOSS}
                    </motion.p>
                  )}
                </motion.div>
              )}

              {show(3.9) && (
                <motion.div key="cards" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-2">
                  {[
                    { id: 'masala_dosa', name: 'Masala Dosa', qty: 2, price: 180, at: 3.9 },
                    { id: 'filter_coffee', name: 'Filter Coffee', qty: 1, price: 40, at: 4.3 },
                  ].map((d) =>
                    show(d.at) ? (
                      <motion.div
                        key={d.id}
                        initial={{ opacity: 0, x: -30, scale: 0.9 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 220, damping: 20 }}
                        className="flex items-center gap-2.5 rounded-2xl bg-paper p-2 pr-3 shadow-slip"
                      >
                        <SteelPlate menuItemId={d.id} name={d.name} size={46} />
                        <p className="min-w-0 flex-1 text-sm font-bold">
                          {d.qty} × {d.name}
                        </p>
                        <span className="text-sm font-semibold tnum">₹{d.price}</span>
                      </motion.div>
                    ) : null
                  )}
                </motion.div>
              )}

              {show(5.2) && (
                <motion.p
                  key="check"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors duration-500 ${
                    checked ? 'bg-leaf-tint text-leaf-deep' : 'bg-kumkum-tint text-kumkum-deep'
                  }`}
                >
                  {checked ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4 shrink-0 animate-pulse" aria-hidden="true" />}
                  {checked ? 'No cashew in either dish. Kitchen told about the allergy.' : 'Checking both dishes for cashew…'}
                </motion.p>
              )}

              {show(7.4) && (
                <motion.div key="reply" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-leaf text-paper">
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div>
                    <p lang="kn" className="text-sm leading-snug">{REPLY}</p>
                    <p className="mt-0.5 text-[0.7rem] text-ink-3">Spoken aloud by Sarvam</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom of the phone: mic, then the order button */}
          <div className="p-3 pt-0">
            {show(6.1) ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0, scale: pressed ? 0.95 : 1 }}
                className={`flex h-12 items-center justify-center rounded-2xl font-bold transition-colors duration-300 ${show(6.8) ? 'bg-ink text-steel' : 'bg-leaf text-paper'}`}
              >
                {show(6.8) ? 'Sent to the kitchen' : 'Place order, ₹220'}
              </motion.div>
            ) : (
              <div className="glass-bar flex h-14 items-center gap-3 rounded-[22px] px-2">
                <div className="flex flex-1 items-center gap-[3px] px-2" aria-hidden="true">
                  {Array.from({ length: 22 }, (_, i) => (
                    <motion.span
                      key={i}
                      className="w-[3px] rounded-full bg-leaf"
                      animate={listening ? { height: [6, 6 + ((i * 7) % 18), 6] } : { height: 4 }}
                      transition={listening ? { duration: 0.5 + (i % 5) * 0.08, repeat: Infinity, delay: i * 0.03 } : { duration: 0.2 }}
                    />
                  ))}
                </div>
                <span className={`relative inline-flex h-11 w-11 items-center justify-center rounded-full bg-turmeric text-ink ${listening ? 'ring-4 ring-turmeric/40' : ''}`}>
                  {listening && <span className="absolute inset-0 animate-ping rounded-full bg-turmeric/40" />}
                  <Mic className="relative h-5 w-5" aria-hidden="true" />
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {t >= END && (
        <motion.button
          type="button"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => setRun((r) => r + 1)}
          aria-label="Replay the order"
          className="absolute bottom-2 left-0 z-30 inline-flex items-center gap-2 rounded-full bg-page-soft px-4 py-2 text-sm font-semibold ring-1 ring-page hover:bg-page-strong"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Replay<span className="hidden sm:inline"> the order</span>
        </motion.button>
      )}
    </div>
  );
}
