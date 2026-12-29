import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { ShieldCheck } from 'lucide-react';
import { SteelPlate } from '../ui/SteelPlate';
import { ScrubText } from './ScrollType';

/*
 * The allergy check, told as you scroll, on a steel counter. Table 4 says no nuts; a tumbler
 * of chai tips over; the AI's draft lands like a printed slip and is taped down; the server
 * strikes it and stamps it blocked; the safe dish slides in, with other nut-free picks.
 * On wide screens the section pins while the story plays; on phones it plays as it passes.
 * The dishes and their ingredients are the real menu's (data/menu_details.json).
 */

const STEPS = [
  { at: 0, text: 'Table 4 says “no nuts”, in Kannada.' },
  { at: 0.18, text: 'The AI suggests Kesari Bath.' },
  { at: 0.4, text: 'The server finds cashew and blocks it.' },
  { at: 0.58, text: 'The diner gets Mysore Pak instead.' },
];

const SAFE_PICKS = [
  { id: 'masala_chai', name: 'Masala Chai', price: 25 },
  { id: 'filter_coffee', name: 'Filter Coffee', price: 40 },
  { id: 'buttermilk', name: 'Buttermilk', price: 25 },
];

const DINER_WORDS = 'ಸಿಹಿಗೆ Mysore Pak ಪ್ರಯತ್ನಿಸಿ. ಇದರಲ್ಲಿ ಬೀಜಗಳಿಲ್ಲ.'.split(' ');

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/** 0 → 1 across [a, b] of the story */
function useSeg(p: MotionValue<number>, a: number, b: number) {
  return useTransform(p, [a, b], [0, 1], { clamp: true });
}

export function SafetyStory() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const wide = useWide();
  // Pinned: the story runs while the section scrolls past the pin. Phones: while the counter passes.
  const pinned = useScroll({ target: section, offset: ['start 0.55', 'end end'] }).scrollYProgress;
  const passing = useScroll({ target: stage, offset: ['start 0.9', 'end 0.6'] }).scrollYProgress;
  const done = useMotionValue(1);
  const raw = reduce ? done : wide ? pinned : passing;
  const p = useSpring(raw, { stiffness: 140, damping: 30, restDelta: 0.0005 });

  return (
    <section ref={section} data-tone="paper" className="relative lg:h-[300vh]">
      <div className="lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:items-center">
        <div className="mx-auto w-full max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32 lg:py-0">
          <div className="grid gap-14 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-16">
            <div>
              <ScrubText
                text="Allergies are checked by the server, not the AI."
                className="font-wide max-w-[20ch] text-balance text-[clamp(2.1rem,4.4vw,3.4rem)] leading-[1.05] font-bold tracking-[-0.02em]"
              />
              <ol className="mt-9 flex flex-col gap-1">
                {STEPS.map((s, i) => (
                  <Step key={s.text} p={p} from={s.at} to={STEPS[i + 1]?.at ?? 1.01} n={i + 1} text={s.text} />
                ))}
              </ol>
            </div>
            <div ref={stage}>
              <Counter p={p} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** One line of the story; lit while its part plays, kept readable after */
function Step({ p, from, to, n, text }: { p: MotionValue<number>; from: number; to: number; n: number; text: string }) {
  const opacity = useTransform(p, [from - 0.06, from, to - 0.02, to + 0.04], [0.38, 1, 1, 0.55]);
  const fill = useTransform(p, [from, to], [0, 1], { clamp: true });
  const x = useTransform(p, [from - 0.06, from], [-6, 0], { clamp: true });
  return (
    <motion.li style={{ opacity, x }} className="flex items-center gap-4 py-2">
      <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-page-soft text-sm font-bold">
        <motion.span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-full origin-bottom bg-leaf/25" style={{ scaleY: fill }} />
        <span className="relative">{n}</span>
      </span>
      <span className="text-lg leading-snug sm:text-xl">{text}</span>
    </motion.li>
  );
}

function Counter({ p }: { p: MotionValue<number> }) {
  // Table 4's slip
  const chip = useSeg(p, 0, 0.07);
  const chipY = useTransform(chip, [0, 1], [-14, 0]);
  // The chai tumbler tips toward the slip and spills
  const tip = useSeg(p, 0.06, 0.18);
  const tumblerRotate = useTransform(tip, [0, 0.7, 1], [0, -98, -92]);
  const tumblerX = useTransform(tip, [0, 1], [0, -10]);
  const spill = useSeg(p, 0.13, 0.32);
  const spillScale = useTransform(spill, [0, 0.6, 1], [0, 0.85, 1]);
  const drops = useSeg(p, 0.1, 0.24);
  const stain = useTransform(p, [0.3, 0.4], [0, 1], { clamp: true });
  // The AI's draft lands like a printed slip, then gets taped down
  const land = useSeg(p, 0.18, 0.32);
  const slipY = useTransform(land, [0, 0.8, 1], [-150, 8, 0]);
  const slipRotate = useTransform(land, [0, 1], [-16, -2.2]);
  const slipOpacity = useTransform(land, [0, 0.25], [0, 1]);
  const tape = useSeg(p, 0.32, 0.38);
  const tapeScale = useTransform(tape, [0, 1], [1.5, 1]);
  const tape2 = useSeg(p, 0.35, 0.41);
  const tape2Scale = useTransform(tape2, [0, 1], [1.5, 1]);
  // The server's check
  const strike = useSeg(p, 0.42, 0.5);
  const stamp = useSeg(p, 0.5, 0.56);
  const stampScale = useTransform(stamp, [0, 0.7, 1], [2.2, 0.94, 1]);
  const why = useSeg(p, 0.53, 0.59);
  // What the diner sees, then other nut-free picks
  const sees = useSeg(p, 0.58, 0.7);
  const seesY = useTransform(sees, [0, 1], [40, 0]);
  const seesScale = useTransform(sees, [0, 1], [0.94, 1]);
  const picks = useSeg(p, 0.76, 0.8);

  return (
    <div className="steel-counter relative rounded-[36px] p-5 text-ink shadow-lift sm:p-8">
      {/* Table 4's slip and its one rule */}
      <motion.div style={{ opacity: chip, y: chipY }} className="relative z-20 flex flex-wrap items-center gap-2 pr-20">
        <span className="rounded-full bg-ink px-3 py-1 text-sm font-bold text-steel">Table 4</span>
        <span className="rounded-full bg-kumkum-tint px-3 py-1 text-sm font-bold text-kumkum-deep">No nuts</span>
        <span lang="kn" className="text-sm font-semibold text-ink-2">“ಸಿಹಿ ಏನಾದರೂ ಇದೆಯಾ?”</span>
      </motion.div>

      {/* Chai: the tumbler tips, a few drops fly, the puddle spreads under the slip */}
      <div aria-hidden="true" className="pointer-events-none absolute top-3 right-3 z-10 h-[150px] w-[260px] origin-top-right max-sm:scale-75 sm:right-8 lg:top-[108px]">
        <motion.svg viewBox="0 0 260 150" className="absolute inset-0 h-full w-full overflow-visible" style={{ scale: spillScale, originX: 0.86, originY: 0.55 }}>
          <defs>
            <radialGradient id="chai" cx="0.7" cy="0.4" r="0.8">
              <stop offset="0" stopColor="#B57A45" />
              <stop offset="1" stopColor="#8A5328" />
            </radialGradient>
          </defs>
          <path
            d="M226 84c18 2 30 14 22 28-7 12-26 10-40 16-17 7-26 22-50 19-22-3-24-18-44-20-24-2-46 10-62 0-15-9-6-27 12-32 20-6 34 2 52-8 16-9 22-24 46-24 22 0 30 11 44 15 8 2 12 5 20 6z"
            fill="url(#chai)"
            opacity="0.86"
          />
          <ellipse cx="190" cy="92" rx="26" ry="6" fill="#fff" opacity="0.28" />
          <ellipse cx="96" cy="118" rx="14" ry="3.5" fill="#fff" opacity="0.2" />
        </motion.svg>
        {[
          { x: -70, y: 30, s: 9, d: 0 },
          { x: -110, y: 6, s: 6, d: 0.15 },
          { x: -40, y: 54, s: 7, d: 0.3 },
        ].map((d, i) => (
          <Drop key={i} t={drops} {...d} />
        ))}
        {/* Dabara stays put; the tumbler tips out of it */}
        <svg viewBox="0 0 80 40" className="absolute right-0 bottom-[34px] h-[34px] w-[68px]">
          <defs>
            <linearGradient id="steelA" x1="0" x2="1">
              <stop offset="0" stopColor="#9AA3A6" />
              <stop offset="0.45" stopColor="#F2F5F5" />
              <stop offset="1" stopColor="#8D9699" />
            </linearGradient>
          </defs>
          <path d="M4 6h72l-8 30H12z" fill="url(#steelA)" />
          <ellipse cx="40" cy="6" rx="36" ry="5" fill="#C9D0D2" />
          <ellipse cx="40" cy="6" rx="30" ry="3.4" fill="#8A5328" opacity="0.85" />
        </svg>
        <motion.svg
          viewBox="0 0 50 74"
          className="absolute right-[10px] bottom-[50px] h-[74px] w-[50px]"
          style={{ rotate: tumblerRotate, x: tumblerX, originX: 0.08, originY: 1 }}
        >
          <defs>
            <linearGradient id="steelB" x1="0" x2="1">
              <stop offset="0" stopColor="#8D9699" />
              <stop offset="0.4" stopColor="#F4F7F7" />
              <stop offset="1" stopColor="#7F888B" />
            </linearGradient>
          </defs>
          <path d="M2 4h46l-5 68H7z" fill="url(#steelB)" />
          <ellipse cx="25" cy="4" rx="23" ry="3.5" fill="#D5DBDC" />
          <ellipse cx="25" cy="4.5" rx="19" ry="2.4" fill="#8A5328" />
          <path d="M5 22h40" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.2" />
        </motion.svg>
      </div>

      {/* The AI's draft, printed and taped down */}
      <motion.div style={{ y: slipY, rotate: slipRotate, opacity: slipOpacity }} className="relative z-20 mt-8 w-[min(100%,25rem)] drop-shadow-[0_10px_14px_rgba(15,42,29,0.16)]">
        <div className="receipt relative bg-[#FFFDF6] px-5 pt-4 pb-14">
          {/* Where the chai reached the slip */}
          <motion.svg aria-hidden="true" viewBox="0 0 60 60" style={{ opacity: stain }} className="pointer-events-none absolute -top-3 -right-3 h-16 w-16">
            <circle cx="30" cy="30" r="22" fill="none" stroke="#8A5328" strokeOpacity="0.32" strokeWidth="3" strokeDasharray="60 6 30 4" />
            <circle cx="30" cy="30" r="19" fill="#8A5328" fillOpacity="0.06" />
          </motion.svg>
          <p className="flex items-center justify-between text-xs font-semibold text-ink-3">
            <span>The AI's draft</span>
            <span className="tnum">KOT 0412</span>
          </p>
          <div className="my-2 border-t border-dashed border-ink/20" />
          <p lang="kn" className="relative inline-block text-xl leading-snug">
            ಸಿಹಿಗೆ ಕೇಸರಿ ಬಾತ್ ಚೆನ್ನಾಗಿರುತ್ತದೆ.
            <motion.span aria-hidden="true" className="absolute top-[55%] left-[-2%] h-[3px] w-[104%] origin-left rounded-full bg-kumkum" style={{ scaleX: strike }} />
          </p>
          <p className="mt-1 flex justify-between text-sm text-ink-2">
            <span>1 × Kesari Bath</span>
            <span className="tnum">₹60</span>
          </p>
          <motion.p style={{ opacity: why }} className="mt-3 flex items-center gap-2 text-[0.95rem] font-semibold text-kumkum-deep">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Kesari Bath has cashew.
          </motion.p>
        </div>
        {/* Rubber stamp from the server */}
        <motion.span
          aria-hidden="true"
          style={{ opacity: stamp, scale: stampScale, rotate: -9 }}
          className="absolute right-4 bottom-4 rounded-md border-[3px] border-double border-kumkum px-3 py-0.5 font-wide text-lg font-bold text-kumkum mix-blend-multiply"
        >
          Blocked
        </motion.span>
        {/* Masking tape, slapped on one corner then the other */}
        <motion.span aria-hidden="true" style={{ opacity: tape, scale: tapeScale, rotate: -38 }} className="tape absolute -top-2 -left-5 h-7 w-20" />
        <motion.span aria-hidden="true" style={{ opacity: tape2, scale: tape2Scale, rotate: 34 }} className="tape absolute -top-2 -right-5 h-7 w-20" />
      </motion.div>

      {/* What the diner sees */}
      <motion.div style={{ opacity: sees, y: seesY, scale: seesScale }} className="relative z-20 mt-5 rounded-[24px] bg-paper p-4 shadow-slip ring-2 ring-leaf/40 sm:p-5">
        <p className="text-sm font-semibold text-leaf-deep">What the diner sees</p>
        <div className="mt-2.5 flex items-center gap-4">
          <SteelPlate menuItemId="mysore_pak" name="Mysore Pak" size={64} />
          <p lang="kn" className="text-xl leading-snug">
            {DINER_WORDS.map((w, i) => (
              <Word key={i} p={p} i={i} n={DINER_WORDS.length}>
                {w}
              </Word>
            ))}
          </p>
        </div>
      </motion.div>

      {/* Other dishes with no nuts, offered alongside */}
      <div className="relative z-20 mt-5">
        <motion.p style={{ opacity: picks }} className="text-sm font-semibold text-ink-2">
          Also nut-free, to go with it
        </motion.p>
        <ul className="mt-2.5 grid grid-cols-3 gap-2">
          {SAFE_PICKS.map((d, i) => (
            <Pick key={d.id} p={p} at={0.78 + i * 0.045} {...d} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function Drop({ t, x, y, s, d }: { t: MotionValue<number>; x: number; y: number; s: number; d: number }) {
  const local = useTransform(t, [d, Math.min(1, d + 0.6)], [0, 1], { clamp: true });
  const dx = useTransform(local, [0, 1], [0, x]);
  // An arc: up a little, then down
  const dy = useTransform(local, [0, 0.4, 1], [0, -18, y]);
  const opacity = useTransform(local, [0, 0.1, 0.85, 1], [0, 1, 1, 0]);
  return (
    <motion.span
      className="absolute rounded-full bg-[#8A5328]"
      style={{ right: 52, bottom: 104, width: s, height: s, x: dx, y: dy, opacity }}
    />
  );
}

function Word({ p, i, n, children }: { p: MotionValue<number>; i: number; n: number; children: string }) {
  const a = 0.64 + (i / n) * 0.12;
  const opacity = useTransform(p, [a, a + 0.04], [0, 1]);
  const y = useTransform(p, [a, a + 0.04], [8, 0]);
  return (
    <motion.span className="inline-block pr-[0.28em]" style={{ opacity, y }}>
      {children}
    </motion.span>
  );
}

function Pick({ p, at, id, name, price }: { p: MotionValue<number>; at: number; id: string; name: string; price: number }) {
  const t = useTransform(p, [at, at + 0.05], [0, 1], { clamp: true });
  const scale = useTransform(t, [0, 0.7, 1], [0.6, 1.06, 1]);
  const y = useTransform(t, [0, 1], [24, 0]);
  return (
    <motion.li style={{ opacity: t, scale, y }} className="flex flex-col items-center gap-1 rounded-2xl bg-paper/80 px-1 py-2.5 text-center ring-1 ring-steel-3">
      <SteelPlate menuItemId={id} name={name} size={48} />
      <span className="text-[0.82rem] leading-tight font-semibold">{name}</span>
      <span className="text-xs text-ink-3 tnum">₹{price}</span>
    </motion.li>
  );
}
