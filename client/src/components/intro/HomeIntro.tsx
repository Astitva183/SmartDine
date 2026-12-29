import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Mic } from 'lucide-react';
import { motion } from 'motion/react';
import { Grain, Parallax, SkipButton, Spotlight, usePointerSprings, useSkipKeys, type IntroProps } from './introKit';

/**
 * Home intro.
 *   1. listen:  the mic hears a mixed Kannada/Hindi/English order
 *   2. morph:   the mic squeezes into a turmeric cursor
 *   3. write:   the cursor writes the headline
 *   4. handoff: the dark room fades and the headline flies into the home page headline
 */

const PEN_ID = 'sd-intro-pen';
/** Used only if the home page has no headline marked with data-hero-title */
const FALLBACK_TITLE = 'Say the order. The kitchen gets every word.';
const HEARD = ['ondu', 'masala', 'dose,', 'no', 'onion,', 'eradu', 'idli,', 'do', 'chai'];

/** Kannada and Devanagari letters drifting in the background: the languages the mic hears. */
const GLYPHS: { ch: string; x: string; y: string; size: string; o: number; d: number }[] = [
  { ch: 'ಮ', x: '6%', y: '12%', size: '9rem', o: 0.07, d: 9 },
  { ch: 'ದ', x: '78%', y: '8%', size: '12rem', o: 0.06, d: 11 },
  { ch: 'क', x: '88%', y: '46%', size: '8rem', o: 0.07, d: 8 },
  { ch: 'ಸ', x: '-2%', y: '52%', size: '14rem', o: 0.05, d: 12 },
  { ch: 'न', x: '14%', y: '80%', size: '9rem', o: 0.07, d: 10 },
  { ch: 'ಒ', x: '64%', y: '78%', size: '13rem', o: 0.05, d: 13 },
  { ch: 'ಎ', x: '40%', y: '-4%', size: '7rem', o: 0.06, d: 9 },
  { ch: 'च', x: '52%', y: '90%', size: '6rem', o: 0.08, d: 7 },
  { ch: 'ಇ', x: '92%', y: '86%', size: '7rem', o: 0.06, d: 10 },
  { ch: 'द', x: '28%', y: '30%', size: '5rem', o: 0.05, d: 8 },
];

type Beat = 'enter' | 'listen' | 'morph' | 'write' | 'hold' | 'handoff' | 'skip';

const AT = { listen: 380, morph: 1850, write: 2350 } as const;
const CHAR_MS = 30;
const HOLD_MS = 520;
const MIC = 116;

const TITLE_CLASS = 'font-wide text-[clamp(2.65rem,6.3vw,5.25rem)] leading-[0.98] font-bold tracking-[-0.025em]';

function heroTitle() {
  return document.querySelector<HTMLElement>('[data-hero-title]');
}

/** The home headline's words: its data-hero-text, since a typewriter may still be filling it in */
function heroText() {
  const hero = heroTitle();
  return hero?.dataset.heroText?.trim() || hero?.textContent?.trim() || FALLBACK_TITLE;
}

/** Copy the home headline's type so both wrap their lines in the same places */
function heroType(hero: HTMLElement): CSSProperties {
  const cs = getComputedStyle(hero);
  return {
    width: hero.getBoundingClientRect().width,
    fontFamily: cs.fontFamily,
    fontSize: cs.fontSize,
    fontWeight: cs.fontWeight,
    lineHeight: cs.lineHeight,
    letterSpacing: cs.letterSpacing,
  };
}

export function HomeIntro({ onDone }: IntroProps) {
  const pointer = usePointerSprings();
  const [beat, setBeat] = useState<Beat>('enter');
  const [count, setCount] = useState(0);
  // Read again when writing starts: the home page may mount after the intro does
  const [TITLE, setTitle] = useState(heroText);
  const TITLE_WORDS = TITLE.split(' ');
  const [titleType, setTitleType] = useState<CSSProperties | null>(null);
  const landColor = useRef('#0F2A1D');
  const [flight, setFlight] = useState<{ x: number; y: number } | null>(null);
  const [caret, setCaret] = useState<{ left: number; top: number; height: number } | null>(null);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const charRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // Schedule the beats; the home headline stays hidden until this one lands on it.
  useEffect(() => {
    document.documentElement.dataset.intro = 'on';
    const timers = [
      window.setTimeout(() => setBeat((b) => (b === 'enter' ? 'listen' : b)), AT.listen),
      window.setTimeout(() => {
        // Match the home headline's width so both wrap their lines the same way.
        const hero = heroTitle();
        setTitle(heroText());
        if (hero) {
          setTitleType(heroType(hero));
          landColor.current = getComputedStyle(hero).color;
        }
        setBeat((b) => (b === 'listen' ? 'morph' : b));
      }, AT.morph),
      window.setTimeout(() => setBeat((b) => (b === 'morph' ? 'write' : b)), AT.write),
    ];
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      delete document.documentElement.dataset.intro;
    };
  }, []);

  const skip = () => setBeat((b) => (b === 'handoff' ? b : 'skip'));
  useSkipKeys(skip);

  // The cursor writes one character at a time.
  useEffect(() => {
    if (beat !== 'write') return;
    const id = window.setInterval(() => {
      setCount((c) => {
        const next = c + 1;
        if (next >= TITLE.length) {
          window.clearInterval(id);
          window.setTimeout(() => setBeat((b) => (b === 'write' ? 'hold' : b)), 0);
        }
        return Math.min(next, TITLE.length);
      });
    }, CHAR_MS);
    return () => window.clearInterval(id);
  }, [beat, TITLE.length]);

  // After a beat to read it, fly the headline to where the home page shows it.
  useEffect(() => {
    if (beat !== 'hold') return;
    const t = window.setTimeout(() => {
      const hero = heroTitle();
      const mine = titleRef.current;
      if (hero && mine) {
        const a = mine.getBoundingClientRect();
        const b = hero.getBoundingClientRect();
        setFlight({ x: b.left - a.left, y: b.top - a.top });
      }
      setBeat('handoff');
    }, HOLD_MS);
    return () => window.clearTimeout(t);
  }, [beat]);

  // Keep the cursor right after the last written character.
  useLayoutEffect(() => {
    const box = titleRef.current?.getBoundingClientRect();
    if (!box) return;
    const at = charRefs.current[Math.max(0, count - 1)];
    if (!at) return;
    const r = at.getBoundingClientRect();
    setCaret({
      left: (count === 0 ? r.left - 6 : r.right + 2) - box.left,
      top: r.top - box.top + r.height * 0.1,
      height: r.height * 0.8,
    });
  }, [count, titleType, beat]);

  const listening = beat === 'listen';
  const showMic = beat === 'enter' || beat === 'listen';
  const showCaret = beat === 'morph' || beat === 'write' || beat === 'hold';
  const leaving = beat === 'handoff' || beat === 'skip';

  let charIndex = 0;

  return (
        <motion.div
          className="fixed inset-0 z-[100] cursor-pointer overflow-hidden"
          onClick={skip}
          role="presentation"
          aria-label="SmartDine intro. Press any key to skip."
          initial={{ opacity: 1 }}
          animate={{ opacity: beat === 'skip' ? 0 : 1 }}
          transition={{ duration: 0.3 }}
          onAnimationComplete={() => {
            if (beat === 'skip') onDone();
          }}
        >
          {/* The dark room: leaf-glow gradient, drifting script, grain */}
          <motion.div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(120% 80% at 50% 42%, #1F6B43 0%, #123A27 38%, #0B2217 70%, #06140D 100%)',
            }}
            animate={{ opacity: leaving ? 0 : 1 }}
            transition={{ duration: 0.7, ease: [0.4, 0, 0.2, 1], delay: leaving ? 0.08 : 0 }}
          >
            <Spotlight pointer={pointer} color="rgba(244,180,0,0.16)" size={460} />
            {GLYPHS.map((g, i) => (
              <Parallax key={i} pointer={pointer} depth={14 + (i % 4) * 12} className="absolute inset-0">
              <motion.span
                className="absolute font-kannada leading-none font-bold text-paper select-none"
                style={{ left: g.x, top: g.y, fontSize: g.size, opacity: g.o }}
                initial={{ y: 30, opacity: 0 }}
                animate={{ y: [0, -26, 0], opacity: g.o }}
                transition={{
                  y: { duration: g.d, repeat: Infinity, ease: 'easeInOut' },
                  opacity: { duration: 1.2, delay: 0.1 + i * 0.06 },
                }}
              >
                {g.ch}
              </motion.span>
              </Parallax>
            ))}

            {/* Sound rings from the middle: loud while listening, a slow pulse after */}
            <div className="absolute top-1/2 left-1/2">
              {[0, 1, 2, 3].map((i) => (
                <motion.span
                  key={i}
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-turmeric"
                  style={{ width: MIC, height: MIC }}
                  initial={{ scale: 1, opacity: 0 }}
                  animate={{ scale: listening ? 5 : 9, opacity: [listening ? 0.55 : 0.14, 0] }}
                  transition={{
                    duration: listening ? 1.6 : 3.4,
                    repeat: Infinity,
                    ease: 'easeOut',
                    delay: i * (listening ? 0.4 : 0.85),
                  }}
                />
              ))}
            </div>

            <Grain />
            <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_45%,transparent_40%,rgba(0,0,0,0.45)_100%)]" />
          </motion.div>

          {/* Wordmark */}
          <motion.div
            className="absolute top-[7vh] left-1/2 -translate-x-1/2 text-center"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: leaving ? 0 : 1, y: 0 }}
            transition={{ duration: 0.5, delay: leaving ? 0 : 0.15 }}
          >
            <p lang="kn" className="font-kannada text-[1.7rem] leading-none font-bold text-turmeric">
              ನಮ್ಮ ದರ್ಶಿನಿ
            </p>
            <p className="mt-2 text-[0.95rem] text-paper/60">SmartDine Voice</p>
          </motion.div>

          {/* Listening: the mic and what it hears */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="relative flex items-center justify-center" style={{ width: MIC, height: MIC }}>
              {showMic && (
                <motion.div
                  layoutId={PEN_ID}
                  layoutCrossfade={false}
                  className="steel-brushed absolute inset-0 p-[7px] shadow-[0_0_0_10px_rgba(244,180,0,0.12),0_30px_60px_-20px_rgba(0,0,0,0.8)]"
                  style={{ borderRadius: MIC / 2 }}
                  initial={{ scale: 0.2, opacity: 0, rotate: -30 }}
                  animate={{ scale: listening ? [1, 1.07, 1] : 1, opacity: 1, rotate: 0 }}
                  transition={
                    listening
                      ? { scale: { duration: 0.85, repeat: Infinity, ease: 'easeInOut' } }
                      : { type: 'spring', stiffness: 240, damping: 16 }
                  }
                >
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-turmeric text-ink">
                    <Mic className="h-12 w-12" aria-hidden="true" />
                  </span>
                </motion.div>
              )}
            </div>

            <div className="mt-10 flex h-10 items-center gap-[5px]" aria-hidden="true">
              {Array.from({ length: 17 }, (_, i) => {
                const peak = 0.35 + ((i * 37) % 11) / 16;
                return (
                  <motion.span
                    key={i}
                    className="w-[5px] rounded-full bg-turmeric"
                    initial={{ height: 4, opacity: 0 }}
                    animate={
                      listening
                        ? { height: [6, 38 * peak, 10, 32 * peak, 6], opacity: 1 }
                        : { height: 4, opacity: 0 }
                    }
                    transition={
                      listening
                        ? { duration: 0.7 + (i % 4) * 0.12, repeat: Infinity, ease: 'easeInOut', delay: i * 0.03 }
                        : { duration: 0.3 }
                    }
                  />
                );
              })}
            </div>

            <p className="mt-5 max-w-[22ch] text-center font-cond text-[clamp(1.35rem,3.6vw,1.9rem)] leading-snug font-semibold text-paper">
              {HEARD.map((word, i) => (
                <motion.span
                  key={word + i}
                  className="mr-[0.28em] inline-block"
                  initial={{ opacity: 0, y: 14, filter: 'blur(10px)' }}
                  animate={
                    listening
                      ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                      : beat === 'enter'
                        ? { opacity: 0, y: 14, filter: 'blur(10px)' }
                        : { opacity: 0, y: -26, filter: 'blur(10px)' }
                  }
                  transition={{
                    duration: 0.4,
                    ease: [0.22, 1, 0.36, 1],
                    delay: listening ? 0.15 + i * 0.12 : i * 0.025,
                  }}
                >
                  {word}
                </motion.span>
              ))}
            </p>
          </div>

          {/* The headline the cursor writes */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
            <motion.h1
              ref={titleRef}
              aria-label={TITLE}
              className={`relative ${TITLE_CLASS} ${titleType ? '' : 'w-full max-w-[16ch]'}`}
              style={titleType ?? undefined}
              initial={{ color: '#FBFCFA' }}
              animate={
                beat === 'handoff'
                  ? { x: flight?.x ?? 0, y: flight?.y ?? -20, color: landColor.current, opacity: flight ? 1 : 0 }
                  : { x: 0, y: 0, color: '#FBFCFA', opacity: 1 }
              }
              transition={{ duration: 0.8, ease: [0.65, 0, 0.25, 1] }}
              onAnimationComplete={() => {
                if (beat === 'handoff') onDone();
              }}
            >
              {beat === 'hold' || beat === 'handoff' ? (
                // Plain text once written, so it lands exactly on the home headline.
                <span aria-hidden="true">{TITLE}</span>
              ) : (
                TITLE_WORDS.map((word, w) => (
                  <span key={w} aria-hidden="true">
                    <span className="whitespace-nowrap">
                      {Array.from(word).map((ch) => {
                        const idx = charIndex++;
                        const written = idx < count;
                        return (
                          <motion.span
                            key={idx}
                            ref={(el) => {
                              charRefs.current[idx] = el;
                            }}
                            className="inline-block"
                            initial={false}
                            animate={
                              written
                                ? { opacity: 1, y: 0, filter: 'blur(0px)', scale: 1 }
                                : { opacity: 0, y: '0.25em', filter: 'blur(8px)', scale: 0.92 }
                            }
                            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                          >
                            {ch}
                          </motion.span>
                        );
                      })}
                    </span>
                    {w < TITLE_WORDS.length - 1 && ' '}
                  </span>
                ))
              )}

              {showCaret && caret && (
                <motion.span
                  layoutId={PEN_ID}
                  layoutCrossfade={false}
                  layout
                  aria-hidden="true"
                  className="absolute bg-turmeric shadow-[0_0_24px_rgba(244,180,0,0.65)]"
                  style={{
                    left: caret.left,
                    top: caret.top,
                    height: caret.height,
                    width: '0.075em',
                    borderRadius: 4,
                  }}
                  animate={{ opacity: beat === 'hold' ? [1, 0, 1, 0, 1] : 1 }}
                  transition={{
                    layout:
                      beat === 'morph'
                        ? { type: 'spring', stiffness: 150, damping: 19, mass: 1 }
                        : { type: 'spring', stiffness: 900, damping: 55 },
                    opacity: { duration: HOLD_MS / 1000, ease: 'linear' },
                  }}
                />
              )}
            </motion.h1>
          </div>

          <SkipButton onSkip={skip} hidden={leaving} tone="dark" />
        </motion.div>
  );
}
