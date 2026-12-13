import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { BellRing, Check, ChefHat, Database, Ear, ShieldCheck, Smartphone, Sparkles, Volume2 } from 'lucide-react';
import type { ReviewsPayload } from '@smartdine/shared';
import { ReviewCard } from '../diner/ReviewCard';
import { Stars } from '../diner/DishBits';
import { SteelPlate } from '../ui/SteelPlate';
import { TypedText, useTyped } from './ScrollType';

/*
 * One scroll story per section of the landing page, each drawn from what that section says:
 * a ticket that sheds its notes on the way to the kitchen, an order that lights up three
 * screens in turn, reviews dealt out like cards, and one spoken order changing shape as it
 * passes through the system. Scroll back and each story rewinds. Reduced motion: end state.
 */

const INK = '#0F2A1D';
const CHALK = '#EEF2EA';
const TURMERIC = '#F4B400';

export function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const change = () => setOn(mq.matches);
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, [query]);
  return on;
}

/** Scroll progress through `ref` between the two offsets, smoothed; 1 under reduced motion */
function useStory(ref: React.RefObject<HTMLElement | null>, offset: ['start 0.85', 'end 0.55'] | [string, string]) {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: offset as never });
  const done = useMotionValue(1);
  const smooth = useSpring(scrollYProgress, { stiffness: 150, damping: 30, restDelta: 0.0005 });
  return reduce ? done : smooth;
}

function useSeg(p: MotionValue<number>, a: number, b: number) {
  return useTransform(p, [a, b], [0, 1], { clamp: true });
}

/* ------------------------------ details lost ------------------------------ */

const LOSSES = [
  { note: 'ಈರುಳ್ಳಿ ಬೇಡ', lang: 'kn', at: 0.15, tilt: -24, fmt: (t: number) => `${Math.round(5 * t)}–${Math.round(8 * t)}`, label: 'order mistakes a day per 100 covers on paper tickets' },
  { note: 'चीनी कम', lang: 'hi', at: 0.45, tilt: 18, fmt: (t: number) => `₹${Math.round(22 * t)}–${Math.round(36 * t)}k`, label: 'lost every month to remade dishes' },
  { note: 'Table 7, not 1', lang: 'en', at: 0.77, tilt: -14, fmt: (t: number) => `${Math.round(45 * t)} min`, label: 'a night each waiter spends walking to the counter' },
];

/** A handwritten ticket carried from table to kitchen; each note that falls off becomes a cost. */
export function LostTicket() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useStory(ref, ['start 0.9', 'start 0.15']);
  // The ticket's centre crosses the row: over each figure's column as its note falls
  const centre = useTransform(p, [0.05, 0.85], [8, 92], { clamp: true });
  // Kept inside the row on narrow screens
  const left = useMotionTemplate`clamp(0px, calc(${centre}% - var(--slip) / 2), calc(100% - var(--slip)))`;
  const bob = useTransform(p, (v) => Math.sin(v * 38) * 3);
  const arrived = useSeg(p, 0.86, 0.92);
  const arrivedScale = useTransform(arrived, [0, 0.7, 1], [0.4, 1.1, 1]);

  return (
    <div ref={ref} className="mt-14">
      <div className="relative h-[150px] [--slip:132px] sm:h-[160px] sm:[--slip:156px]" aria-hidden="true">
        {/* The way from the table to the pass */}
        <div className="absolute top-[58px] right-12 left-12 border-t-2 border-dashed border-current opacity-15" />
        <div className="absolute top-8 left-0 flex flex-col items-center gap-1">
          <svg viewBox="0 0 48 40" className="h-10 w-12">
            <ellipse cx="24" cy="12" rx="22" ry="7" fill="#C9D0D2" />
            <path d="M8 14v22M40 14v22" stroke="#8D9699" strokeWidth="3" strokeLinecap="round" />
            <path d="M20 4h8l-1 8h-6z" fill="#E6EBEC" />
          </svg>
          <span className="text-xs font-semibold opacity-60">Table</span>
        </div>
        <div className="absolute top-6 right-0 flex flex-col items-center gap-1">
          <span className="relative inline-flex h-11 w-12 items-center justify-center rounded-lg bg-chalk-board text-chalk">
            <ChefHat className="h-5 w-5" />
            <motion.span style={{ opacity: arrived, scale: arrivedScale }} className="absolute -top-3 -right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-kumkum text-sm font-bold text-paper">
              ?
            </motion.span>
          </span>
          <span className="text-xs font-semibold opacity-60">Kitchen</span>
        </div>

        {/* The ticket, losing a line at each column */}
        <motion.div style={{ left, y: bob }} className="absolute top-6 z-10 w-[var(--slip)] rotate-[-2deg] rounded-md bg-[#FFFDF6] px-3 py-2 text-ink shadow-slip">
          <p className="text-[0.7rem] font-bold text-ink-3">Table 7</p>
          <p className="text-sm leading-tight font-semibold">2 Masala Dosa</p>
          <p className="text-sm leading-tight font-semibold">1 Filter Coffee</p>
          {LOSSES.map((l) => (
            <TicketLine key={l.note} p={p} at={l.at} lang={l.lang}>
              {l.note}
            </TicketLine>
          ))}
        </motion.div>

        {LOSSES.map((l, i) => (
          <FallingNote key={l.note} p={p} at={l.at} tilt={l.tilt} x={`${(i * 2 + 1) * (100 / 6)}%`} lang={l.lang}>
            {l.note}
          </FallingNote>
        ))}
      </div>

      <dl className="mt-6 grid gap-12 sm:grid-cols-3 sm:gap-10">
        {LOSSES.map((l) => (
          <Loss key={l.label} p={p} at={l.at} fmt={l.fmt} label={l.label} />
        ))}
      </dl>
    </div>
  );
}

function TicketLine({ p, at, lang, children }: { p: MotionValue<number>; at: number; lang: string; children: ReactNode }) {
  const opacity = useTransform(p, [at - 0.01, at], [1, 0]);
  return (
    <motion.p lang={lang} style={{ opacity }} className="text-[0.8rem] leading-tight font-semibold text-kumkum-deep">
      {children}
    </motion.p>
  );
}

function FallingNote({ p, at, tilt, x, lang, children }: { p: MotionValue<number>; at: number; tilt: number; x: string; lang: string; children: ReactNode }) {
  const t = useSeg(p, at, at + 0.14);
  const y = useTransform(t, [0, 1], [0, 92]);
  const sway = useTransform(t, (v) => Math.sin(v * Math.PI * 2) * 14);
  const rotate = useTransform(t, [0, 1], [0, tilt]);
  const opacity = useTransform(p, [at - 0.005, at, at + 0.1, at + 0.15], [0, 1, 1, 0]);
  return (
    <motion.span
      lang={lang}
      style={{ left: x, y, x: sway, rotate, opacity }}
      className="absolute top-[84px] z-20 -translate-x-1/2 rounded-sm bg-[#FFFDF6] px-2 py-0.5 text-sm font-semibold whitespace-nowrap text-kumkum-deep shadow-slip"
    >
      {children}
    </motion.span>
  );
}

function Loss({ p, at, fmt, label }: { p: MotionValue<number>; at: number; fmt: (t: number) => string; label: string }) {
  const t = useSeg(p, at + 0.08, at + 0.2);
  const text = useTransform(t, fmt);
  const y = useTransform(t, [0, 1], [10, 0]);
  const final = fmt(1);
  return (
    <div>
      <dt className="font-wide text-[clamp(2.6rem,5vw,3.6rem)] leading-none font-bold text-kumkum-deep tnum">
        <span className="sr-only">{final}</span>
        <motion.span aria-hidden="true" style={{ y }} className="inline-block">
          {text}
        </motion.span>
      </dt>
      <dd className="mt-4 max-w-[24ch] text-lg">{label}</dd>
    </div>
  );
}

/* ------------------------------ three screens ----------------------------- */

const SCREENS = [
  { to: '/table/4', Icon: Smartphone, name: 'Table', text: 'The diner orders by talking.', at: 0.12 },
  { to: '/staff', Icon: BellRing, name: 'Floor', text: 'Staff see calls and open orders.', at: 0.42 },
  { to: '/chef', Icon: ChefHat, name: 'Kitchen', text: 'Tickets arrive, allergies in red.', at: 0.7 },
];

/** The QR is scanned, then one order lights up the three screens in turn. */
export function ScreensInStep({ qr, heading }: { qr: string | null; heading: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const p = useStory(ref, ['start 0.85', 'end 0.6']);
  const wide = useMedia('(min-width: 768px)');
  const scan = useTransform(p, [0, 0.12], ['0%', '100%'], { clamp: true });
  const scanOpacity = useTransform(p, [0, 0.02, 0.11, 0.13], [0, 1, 1, 0]);
  const dot = useTransform(p, [0.12, 0.7], [100 / 6, 500 / 6], { clamp: true });
  const dotLeft = useMotionTemplate`${dot}%`;
  const trail = useTransform(p, [0.12, 0.7], [0, 2 / 3], { clamp: true });

  return (
    <div ref={ref}>
      <div className="grid gap-14 lg:grid-cols-[1fr_auto] lg:items-center">
      {heading}
      <figure className="relative flex w-fit items-center gap-5 justify-self-start rounded-[30px] bg-paper p-3.5 pr-7 text-ink">
        <span className="relative block h-36 w-36 overflow-hidden rounded-2xl">
          {qr ? <img src={qr} alt="QR code that opens table 4" className="h-36 w-36" /> : <span className="block h-36 w-36 bg-steel" />}
          <motion.span aria-hidden="true" style={{ top: scan, opacity: scanOpacity }} className="absolute inset-x-0 h-8 -translate-y-1/2 bg-gradient-to-b from-transparent via-leaf/45 to-transparent" />
        </span>
        <figcaption className="max-w-[15ch]">
          <p className="font-wide text-xl font-bold">Table 4</p>
          <p className="mt-1 text-sm text-ink-2">Scan on the same Wi-Fi as this laptop.</p>
        </figcaption>
      </figure>
      </div>

      <div className="relative mt-16">
        {/* The order travels along the top of the three screens */}
        {wide && (
          <div aria-hidden="true" className="absolute -top-6 right-0 left-0 h-2">
            <div className="absolute top-1/2 right-[16.66%] left-[16.66%] border-t-2 border-dashed border-chalk/20" />
            <motion.div style={{ scaleX: trail }} className="absolute top-1/2 left-[16.66%] h-[2px] w-full origin-left -translate-y-1/2 bg-turmeric" />
            <motion.span style={{ left: dotLeft }} className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-turmeric shadow-[0_0_0_6px_rgba(244,180,0,0.22),0_0_18px_rgba(244,180,0,0.8)]" />
          </div>
        )}
        <div className="grid gap-5 md:grid-cols-3">
          {SCREENS.map((s, i) => (
            <ScreenCard key={s.to} p={p} index={i} {...s} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ScreenCard({ p, index, to, Icon, name, text, at }: (typeof SCREENS)[number] & { p: MotionValue<number>; index: number }) {
  const lit = useSeg(p, at - 0.04, at + 0.04);
  const color = useTransform(lit, [0, 1], [CHALK, INK]);
  const muted = useTransform(lit, [0, 1], ['rgba(238,242,234,0.7)', 'rgba(15,42,29,0.72)']);
  const bump = useTransform(lit, [0, 0.6, 1], [1, 1.03, 1]);
  // The floor's bell rings when the order reaches it
  const ringT = useSeg(p, at, at + 0.1);
  const ring = useTransform(ringT, (v) => (index === 1 ? Math.sin(v * Math.PI * 6) * 18 * (1 - v) : 0));
  return (
    <motion.div style={{ scale: bump }}>
      <Link to={to} className="group relative flex min-h-64 flex-col justify-between overflow-hidden rounded-[30px] bg-page-soft p-7 ring-1 ring-page">
        <motion.span aria-hidden="true" style={{ opacity: lit }} className="absolute inset-0 bg-turmeric" />
        <motion.div style={{ color }} className="relative flex items-start justify-between gap-3">
          <motion.span style={{ rotate: ring }} className="origin-top shrink-0">
            <Icon className="h-7 w-7" aria-hidden="true" />
          </motion.span>
          <div aria-hidden="true" className="min-h-[4.5rem]">
            {index === 0 && <TableScene p={p} at={at} />}
            {index === 1 && <FloorScene p={p} at={at} />}
            {index === 2 && <KitchenScene p={p} at={at} />}
          </div>
        </motion.div>
        <div className="relative">
          <motion.h3 style={{ color }} className="font-wide text-4xl font-bold">
            {name}
          </motion.h3>
          <motion.p style={{ color: muted }} className="mt-2 text-lg">
            {text}
          </motion.p>
        </div>
      </Link>
    </motion.div>
  );
}

/** The diner's request, typed into a chat bubble */
function TableScene({ p, at }: { p: MotionValue<number>; at: number }) {
  const said = 'Two masala dosa, no onion';
  const [go, setGo] = useState(false);
  useMotionValueEvent(p, 'change', (v) => setGo(v >= at));
  const reduce = useReducedMotion();
  const n = useTyped(said, go, Boolean(reduce), 1.6);
  const opacity = useSeg(p, at - 0.03, at);
  return (
    <motion.p style={{ opacity }} className="max-w-[13rem] rounded-2xl rounded-br-md bg-ink px-3 py-2 text-sm font-semibold text-steel">
      <TypedText text={said} n={n} />
    </motion.p>
  );
}

/** A slip says which table ordered */
function FloorScene({ p, at }: { p: MotionValue<number>; at: number }) {
  const slip = useSeg(p, at + 0.02, at + 0.08);
  const x = useTransform(slip, [0, 1], [30, 0]);
  return (
    <div className="flex items-center gap-2">
      <motion.span style={{ opacity: slip, x }} className="rounded-full bg-ink px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-steel">
        Table 4 ordered
      </motion.span>
    </div>
  );
}

/** The ticket drops onto the rail with the allergy in red */
function KitchenScene({ p, at }: { p: MotionValue<number>; at: number }) {
  const t = useSeg(p, at, at + 0.1);
  const y = useTransform(t, [0, 0.75, 1], [-60, 4, 0]);
  const rotate = useTransform(t, [0, 1], [-10, 3]);
  return (
    <motion.div style={{ y, rotate, opacity: t }} className="w-36 rounded-md bg-paper px-3 py-2 text-ink shadow-slip">
      <p className="text-[0.7rem] font-bold text-ink-3">Table 4</p>
      <p className="text-sm leading-tight font-semibold">2 Masala Dosa</p>
      <p className="text-sm leading-tight font-bold text-kumkum">No onion</p>
    </motion.div>
  );
}

/* --------------------------------- reviews -------------------------------- */

const DISH_IN_REVIEW: Array<[RegExp, string, string]> = [
  [/masala dosa|dosa/i, 'masala_dosa', 'Masala Dosa'],
  [/bisi bele/i, 'bisi_bele_bath', 'Bisi Bele Bath'],
  [/idli|vada/i, 'idli_vada', 'Idli Vada'],
  [/kesari/i, 'kesari_bath', 'Kesari Bath'],
  [/coffee/i, 'filter_coffee', 'Filter Coffee'],
  [/pongal/i, 'ven_pongal', 'Ven Pongal'],
];

function dishFor(text: string): [string, string] {
  const hit = DISH_IN_REVIEW.find(([re]) => re.test(text));
  return hit ? [hit[1], hit[2]] : ['filter_coffee', 'Filter Coffee'];
}

/** The rating counts up while the stars fill; the cards are dealt from one stack. */
export function DealtReviews({ data, title }: { data: ReviewsPayload; title: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const p = useStory(ref, ['start 0.9', 'start 0.25']);
  const wide = useMedia('(min-width: 768px)');
  const rating = data.place.rating ?? 0;
  const count = useSeg(p, 0, 0.35);
  const shown = useTransform(count, (v) => (rating * v).toFixed(1));
  const total = useTransform(count, (v) => String(Math.round(data.place.total * v)));
  const starClip = useTransform(count, (v) => `inset(0 ${100 - v * 100}% 0 0)`);

  return (
    <div ref={ref}>
      <div className="flex flex-wrap items-end justify-between gap-8">
        {title}
        <div className="flex items-center gap-4">
          <p className="font-wide text-5xl font-bold tnum">
            <span className="sr-only">{rating.toFixed(1)}</span>
            <motion.span aria-hidden="true">{shown}</motion.span>
          </p>
          <div>
            <motion.div style={{ clipPath: starClip }}>
              <Stars value={rating} size="md" />
            </motion.div>
            <p className="mt-1 text-sm text-page-muted tnum">
              <motion.span>{total}</motion.span> reviews
            </p>
          </div>
        </div>
      </div>
      <ul className="mt-20 grid gap-5 md:grid-cols-3">
        {data.reviews.slice(0, 3).map((r, i) => (
          <DealtCard key={`${r.author}-${i}`} p={p} i={i} wide={wide} dish={dishFor(r.text)}>
            <ReviewCard review={r} compact />
          </DealtCard>
        ))}
      </ul>
    </div>
  );
}

function DealtCard({ p, i, wide, dish, children }: { p: MotionValue<number>; i: number; wide: boolean; dish: [string, string]; children: ReactNode }) {
  const t = useSeg(p, 0.12 + i * 0.12, 0.42 + i * 0.12);
  // On wide screens every card starts on the middle one's stack; on phones they rise in turn
  const fromX = wide ? [105, 0, -105][i] : 0;
  const fromRotate = [-9, 4, 10][i];
  const x = useTransform(t, [0, 1], [`${fromX}%`, '0%']);
  const y = useTransform(t, [0, 1], [wide ? 30 + i * 6 : 60, 0]);
  const rotate = useTransform(t, [0, 1], [fromRotate, 0]);
  const opacity = useTransform(t, [0, 0.15], [wide && i !== 1 ? 0.6 : 0, 1]);
  // The dish the review talks about rises from behind the card
  const rise = useSeg(p, 0.45 + i * 0.1, 0.62 + i * 0.1);
  const plateY = useTransform(rise, [0, 0.8, 1], [46, -6, 0]);
  const plateRotate = useTransform(rise, [0, 1], [-30, i % 2 ? 8 : -8]);
  return (
    <motion.li style={{ x, y, rotate, opacity, zIndex: 3 - Math.abs(1 - i) }} className="relative">
      <motion.div aria-hidden="true" style={{ y: plateY, rotate: plateRotate, opacity: rise }} className="absolute -top-11 right-6 z-0">
        <SteelPlate menuItemId={dish[0]} name={dish[1]} size={72} />
      </motion.div>
      <div className="relative z-10 h-full rounded-[26px] bg-paper p-6 text-ink shadow-slip">{children}</div>
    </motion.li>
  );
}

/* ------------------------------ one order's trip ----------------------------- */

const STAGES = [
  { Icon: Ear, name: 'Hear', tech: 'Sarvam Saaras' },
  { Icon: Sparkles, name: 'Understand', tech: 'Gemini' },
  { Icon: ShieldCheck, name: 'Check', tech: 'Our server' },
  { Icon: Database, name: 'Send', tech: 'Supabase Realtime' },
  { Icon: Volume2, name: 'Speak', tech: 'Sarvam Bulbul' },
];

/** What the order looks like at each stop */
function Carried({ stage }: { stage: number }) {
  if (stage === 0) {
    return (
      <span className="flex h-5 items-center gap-[3px]" aria-label="Speech">
        {[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8].map((h, k) => (
          <span key={k} className="voice-bar w-[3px] rounded-full bg-turmeric" style={{ height: `${h * 100}%`, animationDelay: `${k * 90}ms` }} />
        ))}
      </span>
    );
  }
  if (stage === 1) return <span lang="kn">ಎರಡು ಮಸಾಲೆ ದೋಸೆ, ಈರುಳ್ಳಿ ಬೇಡ</span>;
  if (stage === 2)
    return (
      <span className="flex items-center gap-1.5">
        <Check className="h-4 w-4 text-turmeric" aria-hidden="true" /> 2 Masala Dosa, no onion
      </span>
    );
  if (stage === 3) return <span>Ticket 12 sent to kitchen and floor</span>;
  return <span lang="kn">ಆರ್ಡರ್ ಅಡುಗೆಮನೆಗೆ ಹೋಯಿತು</span>;
}

/** One spoken order, carried along the line, changing shape at each stop. */
export function OrderTrip() {
  const ref = useRef<HTMLOListElement>(null);
  // The page ends soon after this section, so the trip must finish while it is still low on screen
  const p = useStory(ref, ['start 0.95', 'start 0.62']);
  const wide = useMedia('(min-width: 768px)');
  const reduce = useReducedMotion();
  const along = useTransform(p, [0.08, 0.86], [0, 4], { clamp: true });
  const [stage, setStage] = useState(reduce ? 4 : 0);
  useMotionValueEvent(along, 'change', (v) => setStage(Math.min(4, Math.round(v))));
  // Icons sit at the start of five equal columns (gap 1.5rem); the carrier rides above them
  const left = useMotionTemplate`calc(${along} * (100% - 6rem) / 5 + ${along} * 1.5rem + 1.75rem)`;
  const line = useTransform(along, [0, 4], [0, 1]);

  return (
    <ol ref={ref} className="relative mt-24 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 md:mt-28 md:grid-cols-5">
      {wide && (
        <>
          <span aria-hidden="true" className="absolute top-7 right-[calc((100%-6rem)/5-1.75rem)] left-7 h-[3px] rounded-full bg-current opacity-10" />
          <motion.span aria-hidden="true" style={{ scaleX: line }} className="absolute top-7 right-[calc((100%-6rem)/5-1.75rem)] left-7 h-[3px] origin-left rounded-full bg-turmeric" />
          <motion.div style={{ left }} className="absolute -top-14 z-20 -translate-x-1/2">
            <div className="relative rounded-full bg-ink px-3.5 py-2 text-sm font-semibold whitespace-nowrap text-steel shadow-lift">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={stage} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="block">
                  <Carried stage={stage} />
                </motion.span>
              </AnimatePresence>
              <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-ink" />
            </div>
          </motion.div>
        </>
      )}
      {STAGES.map((s, i) => (
        <Stop key={s.name} p={along} i={i} {...s} wide={wide} />
      ))}
    </ol>
  );
}

function Stop({ p, i, Icon, name, tech, wide }: (typeof STAGES)[number] & { p: MotionValue<number>; i: number; wide: boolean }) {
  const lit = useTransform(p, [i - 0.35, i], [0, 1], { clamp: true });
  const bg = useTransform(lit, [0, 1], [INK, TURMERIC]);
  const fg = useTransform(lit, [0, 1], [TURMERIC, INK]);
  const pop = useTransform(lit, [0, 0.6, 1], [1, 1.16, 1]);
  const caption = useTransform(lit, [0.5, 1], [0, 1]);
  return (
    <li className="relative">
      <motion.span style={{ backgroundColor: bg, color: fg, scale: pop }} className="relative z-10 inline-flex h-14 w-14 items-center justify-center rounded-2xl shadow-lift">
        <Icon className="h-6 w-6" aria-hidden="true" />
        {i === 4 && <SpeakerRings lit={lit} />}
      </motion.span>
      <h3 className="font-wide mt-5 text-xl font-bold">{name}</h3>
      <p className="mt-0.5 text-page-muted">{tech}</p>
      {/* Phones have no carrier: each stop shows what the order looks like there */}
      {!wide && (
        <motion.p style={{ opacity: caption }} className="mt-2 text-sm font-semibold">
          <Carried stage={i} />
        </motion.p>
      )}
    </li>
  );
}

function SpeakerRings({ lit }: { lit: MotionValue<number> }) {
  return (
    <motion.span aria-hidden="true" style={{ opacity: lit }} className="pointer-events-none absolute inset-0">
      <span className="speaker-ring absolute inset-0 rounded-2xl ring-2 ring-turmeric" />
      <span className="speaker-ring absolute inset-0 rounded-2xl ring-2 ring-turmeric [animation-delay:0.6s]" />
    </motion.span>
  );
}
