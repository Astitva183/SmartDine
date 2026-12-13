import { useEffect, useRef, useState, type ElementType } from 'react';
import { motion, useInView, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { SteelPlate } from '../ui/SteelPlate';

/**
 * A heading typed in when it comes into view: letters appear one at a time behind a
 * turmeric caret, with a beat after commas and full stops, then the caret blinks and goes.
 * The untyped rest is kept as invisible text, so the lines never reflow while it types.
 * Screen readers get the whole sentence at once; reduced motion shows it typed.
 */
export function ScrubText({ text, as = 'h2', className = '' }: { text: string; as?: ElementType; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const n = useTyped(text, seen, Boolean(reduce));
  const Tag = as;
  return (
    <Tag ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        <TypedText text={text} n={n} />
      </span>
    </Tag>
  );
}

/** How many letters of `text` are typed so far, once `go` is true */
export function useTyped(text: string, go: boolean, instant = false, speed = 1) {
  const [n, setN] = useState(instant ? text.length : 0);
  useEffect(() => {
    if (instant) {
      setN(text.length);
      return;
    }
    if (!go) return;
    let i = 0;
    let timer = 0;
    const tick = () => {
      i += 1;
      setN(i);
      if (i >= text.length) return;
      const ch = text[i - 1];
      const wait = /[.,!?:]/.test(ch) ? 240 : ch === ' ' ? 60 : 24 + Math.random() * 34;
      timer = window.setTimeout(tick, wait / speed);
    };
    timer = window.setTimeout(tick, 140);
    return () => window.clearTimeout(timer);
  }, [text, go, instant, speed]);
  return n;
}

/** Typed letters, the caret glued to the last one, and the rest held invisibly so lines never move */
export function TypedText({ text, n }: { text: string; n: number }) {
  return (
    <>
      {text.slice(0, Math.max(0, n - 1))}
      <span className="whitespace-nowrap">
        {n > 0 ? text[n - 1] : ''}
        <Caret done={n >= text.length} />
      </span>
      <span className="invisible">{text.slice(n)}</span>
    </>
  );
}

/** A thin caret that sits between typed and untyped text without taking any room */
export function Caret({ done, className = 'bg-turmeric' }: { done: boolean; className?: string }) {
  return (
    <span className="relative">
      <span aria-hidden="true" className={`type-caret absolute top-[0.08em] left-[0.03em] h-[0.9em] w-[0.075em] rounded-full ${done ? 'type-caret-done' : ''} ${className}`} />
    </span>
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
