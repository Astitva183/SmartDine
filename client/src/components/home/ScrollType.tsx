import { useRef, type ElementType } from 'react';
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { SteelPlate } from '../ui/SteelPlate';

/**
 * A heading that writes itself in as you scroll to it: each word goes from faint to full,
 * in reading order, tied to the scroll position rather than a timer. Scroll back up and it
 * fades back. Screen readers get the whole sentence at once.
 */
export function ScrubText({ text, as = 'h2', className = '' }: { text: string; as?: ElementType; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'start 0.45'] });
  const words = text.split(' ');
  const Tag = as;
  return (
    <Tag ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <ScrubWord key={i} progress={scrollYProgress} i={i} n={words.length} still={Boolean(reduce)}>
            {w}
          </ScrubWord>
        ))}
      </span>
    </Tag>
  );
}

function ScrubWord({ progress, i, n, still, children }: { progress: MotionValue<number>; i: number; n: number; still: boolean; children: string }) {
  const start = (i / n) * 0.65;
  const end = start + 0.35;
  const opacity = useTransform(progress, [start, end], [0.14, 1]);
  const y = useTransform(progress, [start, end], ['0.4em', '0em']);
  return (
    <motion.span className="inline-block pr-[0.24em] will-change-transform" style={still ? undefined : { opacity, y }}>
      {children}
    </motion.span>
  );
}

const DISHES = [
  { id: 'masala_dosa', en: 'Masala Dosa', kn: 'ಮಸಾಲೆ ದೋಸೆ' },
  { id: 'filter_coffee', en: 'Filter Coffee', kn: 'ಫಿಲ್ಟರ್ ಕಾಫಿ' },
  { id: 'idli_vada', en: 'Idli Vada', kn: 'ಇಡ್ಲಿ ವಡೆ' },
  { id: 'kesari_bath', en: 'Kesari Bath', kn: 'ಕೇಸರಿ ಬಾತ್' },
  { id: 'mysore_pak', en: 'Mysore Pak', kn: 'ಮೈಸೂರು ಪಾಕ್' },
];

const HELLOS = [
  { text: 'ನಮಸ್ಕಾರ', lang: 'kn' },
  { text: 'नमस्ते', lang: 'hi' },
  { text: 'வணக்கம்', lang: 'ta' },
  { text: 'నమస్కారం', lang: 'te' },
  { text: 'നമസ്കാരം', lang: 'ml' },
  { text: 'Hello', lang: 'en' },
];

/**
 * Two bands of type that slide sideways as the page scrolls: the dishes the diner can ask
 * for, then hello in each of the six table languages, running the other way in outline.
 * It sits where the green wall turns to steel, so the letters change colour as they pass.
 */
export function DishRibbon() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const x1 = useTransform(scrollYProgress, [0, 1], ['2%', '-38%']);
  const x2 = useTransform(scrollYProgress, [0, 1], ['-38%', '2%']);
  const spin = useTransform(scrollYProgress, [0, 1], [-60, 120]);
  const row = [...DISHES, ...DISHES, ...DISHES];
  const hellos = [...HELLOS, ...HELLOS, ...HELLOS];

  return (
    <div ref={ref} aria-hidden="true" className="relative overflow-hidden py-10 select-none sm:py-14">
      <motion.div className="flex w-max items-center gap-8 whitespace-nowrap" style={reduce ? undefined : { x: x1 }}>
        {row.map((d, i) => (
          <span key={i} className="flex items-center gap-8">
            <span className="font-wide text-[clamp(2.6rem,7vw,6.2rem)] leading-none font-bold tracking-[-0.03em]">{d.en}</span>
            <motion.span style={reduce ? undefined : { rotate: spin }} className="inline-flex">
              <SteelPlate menuItemId={d.id} name={d.en} size={84} />
            </motion.span>
            <span lang="kn" className="font-kannada text-[clamp(2rem,5vw,4.4rem)] leading-none font-bold text-page-accent">
              {d.kn}
            </span>
          </span>
        ))}
      </motion.div>
      <motion.div className="mt-5 flex w-max items-center gap-12 whitespace-nowrap" style={reduce ? undefined : { x: x2 }}>
        {hellos.map((h, i) => (
          <span key={i} lang={h.lang} className="text-hollow text-[clamp(2.4rem,6.4vw,5.6rem)] leading-[1.15] font-bold">
            {h.text}
          </span>
        ))}
      </motion.div>
    </div>
  );
}
