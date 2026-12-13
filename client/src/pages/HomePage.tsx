import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { ArrowUpRight, BellRing, ChefHat, Database, Ear, MessageSquareText, QrCode, ShieldCheck, Smartphone, Sparkles, Volume2 } from 'lucide-react';
import QRCode from 'qrcode';
import type { ReviewsPayload } from '@smartdine/shared';
import { DISH_PHOTO_CREDITS } from '../data/dishPhotos';
import { SD_MOTION } from '../design-system/tokens';
import { LIVE_STEPS, LiveOrder, activeStep } from '../components/home/LiveOrder';
import { LanguageTabs } from '../components/home/LanguageTabs';
import { MOVES, WorldMap } from '../components/home/MarketMap';
import { ReviewCard } from '../components/diner/ReviewCard';
import { Stars } from '../components/diner/DishBits';
import { SteelPlate } from '../components/ui/SteelPlate';
import { useIntroDone, usePointerSprings, type PointerSprings } from '../components/intro/introKit';
import { ToneBackdrop, usePageTone } from '../components/home/PageTone';
import { DishRibbon, ScrubText } from '../components/home/ScrollType';
import { fetchReviews } from '../lib/dinerApi';

const HEADLINE = 'Ask the table what to eat. The kitchen gets every word.';

function Nav() {
  return (
    <header
      className="sticky top-0 z-40 backdrop-blur-md shadow-[0_10px_30px_-24px_rgba(0,0,0,0.8)]"
      style={{ backgroundColor: 'color-mix(in srgb, var(--page-bg) 80%, transparent)' }}
    >
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-3.5 sm:px-10">
        <Link to="/" className="flex items-baseline gap-3">
          <span lang="kn" className="font-kannada text-2xl leading-none font-bold text-page-accent">ನಮ್ಮ ದರ್ಶಿನಿ</span>
          <span className="hidden text-sm font-medium text-page-muted sm:inline">SmartDine</span>
        </Link>
        <nav className="flex items-center gap-1" aria-label="Screens">
          <Link to="/staff" className="hidden rounded-xl px-3.5 py-2 text-sm font-semibold hover:bg-page-soft sm:inline-block">Floor</Link>
          <Link to="/chef" className="rounded-xl px-3.5 py-2 text-sm font-semibold hover:bg-page-soft">Kitchen</Link>
          <Link to="/table/4" className="rounded-xl bg-turmeric px-4 py-2 text-sm font-bold text-ink hover:brightness-105">Sit at table 4</Link>
        </nav>
      </div>
    </header>
  );
}

/** Plates on the wall around the hero: each sits at its own depth, so cursor and scroll move them by different amounts. */
const HERO_PLATES = [
  { id: 'masala_dosa', name: 'Masala Dosa', size: 240, depth: 34, rise: -260, turn: 40, cls: 'top-[6%] right-[-5.5rem] hidden md:block' },
  { id: 'kesari_bath', name: 'Kesari Bath', size: 170, depth: 22, rise: -140, turn: -30, cls: 'top-[9%] left-[-6.5rem] hidden min-[1400px]:block' },
  { id: 'filter_coffee', name: 'Filter Coffee', size: 100, depth: 48, rise: -110, turn: 60, cls: 'bottom-[16%] left-[calc(50%+6.5rem)] hidden xl:block' },
  { id: 'idli_vada', name: 'Idli Vada', size: 92, depth: 16, rise: -90, turn: -50, cls: 'top-[2%] right-[34%] hidden lg:block' },
];

function HeroPlate({ plate, pointer, progress, ready, index }: { plate: (typeof HERO_PLATES)[number]; pointer: PointerSprings; progress: MotionValue<number>; ready: boolean; index: number }) {
  const reduce = useReducedMotion();
  const px = useTransform(pointer.nx, (v) => v * -plate.depth);
  const py = useTransform(pointer.ny, (v) => v * -plate.depth);
  const sy = useTransform(progress, [0, 1], [0, plate.rise]);
  const y = useTransform([py, sy], ([a, b]: number[]) => a + b);
  const rotate = useTransform(progress, [0, 1], [0, plate.turn]);
  return (
    <motion.div aria-hidden="true" className={`pointer-events-none absolute -z-[1] ${plate.cls}`} style={reduce ? undefined : { x: px, y, rotate }}>
      <motion.div
        initial={reduce ? false : { opacity: 0, scale: 0.6, rotate: -25 }}
        animate={ready ? { opacity: 1, scale: 1, rotate: 0 } : {}}
        transition={{ type: 'spring', stiffness: 120, damping: 16, delay: 0.5 + index * 0.12 }}
      >
        <SteelPlate menuItemId={plate.id} name={plate.name} size={plate.size} />
      </motion.div>
    </motion.div>
  );
}

/** A headline word: rises in on load, then drifts up at its own speed as the hero scrolls away. */
function HeroWord({ word, i, ready, progress }: { word: string; i: number; ready: boolean; progress: MotionValue<number> }) {
  const reduce = useReducedMotion();
  const drift = useTransform(progress, [0, 1], [0, -40 - (i % 4) * 34]);
  return (
    <motion.span className="inline-block pr-[0.22em]" style={reduce ? undefined : { y: drift }}>
      <motion.span
        className="inline-block"
        initial={reduce ? false : { opacity: 0, y: '0.5em', filter: 'blur(6px)' }}
        animate={ready ? { opacity: 1, y: 0, filter: 'blur(0px)' } : {}}
        transition={{ duration: 0.6, delay: 0.05 * i, ease: [0.22, 1, 0.36, 1] }}
      >
        {word}
      </motion.span>
    </motion.span>
  );
}

function Hero() {
  const ready = useIntroDone();
  const [t, setT] = useState(0);
  const onTime = useCallback((v: number) => setT(v), []);
  const step = activeStep(t);
  const reduce = useReducedMotion();
  const words = HEADLINE.split(' ');
  const ref = useRef<HTMLElement>(null);
  const pointer = usePointerSprings();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });

  // The phone leans toward the cursor, and sinks a little slower than the page as you scroll
  const tiltY = useTransform(pointer.nx, (v) => v * 9);
  const tiltX = useTransform(pointer.ny, (v) => v * -6);
  const phoneY = useTransform(scrollYProgress, [0, 1], [0, 90]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, 60]);
  const copyFade = useTransform(scrollYProgress, [0.5, 1], [1, 0.55]);

  return (
    <section ref={ref} data-tone="board" className="relative isolate">
      <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 pt-14 pb-6 sm:px-10 lg:grid-cols-[1.12fr_0.88fr] lg:pt-20 lg:pb-8">
        <motion.div style={reduce ? undefined : { y: copyY, opacity: copyFade }}>
          <h1 data-hero-title data-hero-text={HEADLINE} className="font-wide text-[clamp(2.5rem,6vw,5rem)] leading-[0.98] font-bold tracking-[-0.025em]">
            {words.map((w, i) => (
              <HeroWord key={i} word={w} i={i} ready={ready} progress={scrollYProgress} />
            ))}
          </h1>
          <motion.p
            initial={reduce ? false : { opacity: 0 }}
            animate={ready ? { opacity: 1 } : {}}
            transition={{ duration: 0.8, delay: 0.6 }}
            className="mt-6 max-w-[52ch] text-lg leading-relaxed text-page-muted sm:text-xl"
          >
            Diners scan the QR on their table and talk to a food assistant in Kannada, Hindi, Tamil, Telugu, Malayalam or English. It knows what is in every
            dish, keeps allergies in mind, and sends the order straight to the kitchen. A person is always one tap away.
          </motion.p>

          {/* The steps the phone is going through, lit as it reaches each one */}
          <ol className="mt-8 hidden flex-col gap-1.5 lg:flex" aria-label="What happens in the order on the right">
            {LIVE_STEPS.map((s, i) => {
              const on = i === step;
              const done = i < step;
              return (
                <motion.li
                  key={s.label}
                  className="flex items-center gap-3"
                  initial={reduce ? false : { opacity: 0, x: -14 }}
                  animate={ready ? { opacity: 1, x: 0 } : {}}
                  transition={{ duration: 0.45, delay: 0.8 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold tnum transition-all duration-300 ${
                      on ? 'scale-110 bg-turmeric text-ink' : done ? 'bg-leaf text-paper' : 'bg-page-soft text-page-muted'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className={`text-base font-semibold transition-opacity duration-300 sm:text-lg ${on ? 'opacity-100' : done ? 'opacity-80' : 'opacity-45'}`}>{s.label}</span>
                </motion.li>
              );
            })}
          </ol>

          <motion.div
            className="mt-9 flex flex-wrap gap-3"
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={ready ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.5, delay: 1.1, ease: [0.22, 1, 0.36, 1] }}
          >
            <Magnetic>
              <Link to="/table/4" className="inline-flex items-center gap-2 rounded-2xl bg-turmeric px-6 py-3.5 text-lg font-bold text-ink shadow-lift hover:brightness-105">
                Sit at table 4 <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </Magnetic>
            <a href="#try" className="inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-lg font-semibold ring-1 ring-page hover:bg-page-soft">
              Scan it on your phone <QrCode className="h-5 w-5" aria-hidden="true" />
            </a>
          </motion.div>
        </motion.div>

        <motion.div className="relative" style={reduce ? undefined : { y: phoneY, rotateX: tiltX, rotateY: tiltY, transformPerspective: 1100 }}>
          <LiveOrder start={ready} onTime={onTime} />
        </motion.div>
      </div>
      {HERO_PLATES.map((p, i) => (
        <HeroPlate key={p.id} plate={p} pointer={pointer} progress={scrollYProgress} ready={ready} index={i} />
      ))}
    </section>
  );
}

/** Pulls its child a little toward the cursor while the cursor is over it, and lets go with a spring. */
function Magnetic({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const x = useSpring(0, { stiffness: 260, damping: 18 });
  const y = useSpring(0, { stiffness: 260, damping: 18 });
  if (reduce) return <>{children}</>;
  return (
    <motion.span
      className="inline-flex"
      style={{ x, y }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * 0.25);
        y.set((e.clientY - (r.top + r.height / 2)) * 0.35);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.span>
  );
}

function PainFigure({ f, i, progress }: { f: { big: string; label: string; src: string }; i: number; progress: MotionValue<number> }) {
  const reduce = useReducedMotion();
  const y = useTransform(progress, [0, 1], [50 + i * 36, 0]);
  const opacity = useTransform(progress, [0, 0.6], [0, 1]);
  return (
    <motion.div className="lg:px-6 lg:first:pl-0" style={reduce ? undefined : { y, opacity }}>
      <dt className="font-wide text-[2.6rem] leading-none font-bold text-kumkum-deep tnum">{f.big}</dt>
      <dd className="mt-3 text-lg font-medium">{f.label}</dd>
      <dd className="mt-2 text-xs font-semibold text-page-muted">Vendor estimate, {f.src}</dd>
    </motion.div>
  );
}

function Pain() {
  const figures = [
    { big: '5–8', label: 'order errors a day per 100 covers on paper tickets', src: 'DineOpen' },
    { big: '₹22.5–36k', label: 'lost a month to remakes, at about ₹150 each', src: 'DineOpen' },
    { big: '45 min', label: 'a night a waiter spends on about 40 counter trips', src: 'Petpooja' },
    { big: '~60%', label: 'of Indian restaurant operators report staff shortages', src: 'NRAI 2024, via Petpooja' },
  ];
  const ref = useRef<HTMLDListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'start 0.5'] });
  return (
    <section data-tone="steel">
      <div className="mx-auto max-w-[1240px] px-5 pt-10 pb-20 sm:px-10">
        <ScrubText text="Details die between the table and the kitchen." className="font-wide max-w-[22ch] text-[clamp(2rem,4vw,3rem)] leading-tight font-bold" />
        <dl ref={ref} className="mt-10 grid gap-y-8 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-ink/15">
          {figures.map((f, i) => (
            <PainFigure key={f.label} f={f} i={i} progress={scrollYProgress} />
          ))}
        </dl>
      </div>
    </section>
  );
}

function Languages() {
  return (
    <section data-tone="steel">
      <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-10">
        <ScrubText text="Six languages, one menu. The diner picks; the kitchen still reads English." className="font-wide max-w-[24ch] text-[clamp(2rem,4vw,3rem)] leading-tight font-bold" />
        <p className="mt-4 max-w-[60ch] text-lg text-page-muted">Pick a language to see the same question asked and answered in it. Sarvam hears and speaks it; Gemini understands it.</p>
        <div className="mt-10">
          <LanguageTabs />
        </div>
      </div>
    </section>
  );
}

/** The allergy check, as it happened in testing: the AI suggested a cashew dish in Kannada, and the server replaced the reply. */
function Safety() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.5 });
  const reduce = useReducedMotion();
  const struck = seen || Boolean(reduce);
  const steps = [
    { title: 'The diner says it once', text: '“No nuts at this table.” It is saved for everyone at the table, and the menu marks every dish that has them.' },
    { title: 'The AI drafts a reply', text: 'Gemini must list every dish it names, in whatever script it wrote the reply in.' },
    { title: 'The server checks each dish', text: 'Ingredients are matched to allergens: cashew to tree nuts, rava to gluten, ghee to dairy.' },
    { title: 'Anything unsafe is replaced', text: 'The diner only ever sees safe dishes. Adding one they avoid takes a second, deliberate tap.' },
  ];
  return (
    <section data-tone="paper">
      <div className="mx-auto grid max-w-[1240px] gap-12 px-5 py-20 sm:px-10 lg:grid-cols-2 lg:items-center">
        <div>
          <ScrubText text="Allergies are checked by the server, not left to the AI." className="font-wide max-w-[20ch] text-[clamp(2rem,4vw,3rem)] leading-tight font-bold" />
          <ol className="mt-8 flex flex-col gap-5">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="font-wide text-2xl leading-none font-bold text-kumkum tnum">{i + 1}</span>
                <div>
                  <h3 className="text-lg font-bold">{s.title}</h3>
                  <p className="mt-0.5 text-page-muted">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div ref={ref} className="rounded-[32px] bg-steel-2 p-5 text-ink ring-1 ring-ink/5 sm:p-7">
          <p className="text-sm font-semibold text-ink-3">Table 4 avoids nuts. The diner asks in Kannada for something sweet.</p>
          <div className="mt-4 rounded-[22px] bg-paper p-4 shadow-slip">
            <p className="text-xs font-semibold text-ink-3">Gemini's draft</p>
            <p lang="kn" className="relative mt-1 inline-block text-lg">
              ಸಿಹಿಗೆ ಕೇಸರಿ ಬಾತ್ ಚೆನ್ನಾಗಿರುತ್ತದೆ.
              <motion.span
                aria-hidden="true"
                className="absolute top-1/2 left-0 h-[3px] w-full origin-left rounded-full bg-kumkum"
                initial={{ scaleX: 0 }}
                animate={struck ? { scaleX: 1 } : {}}
                transition={{ duration: 0.6, delay: 0.5, ease: 'easeOut' }}
              />
            </p>
            <motion.p
              initial={{ opacity: 0 }}
              animate={struck ? { opacity: 1 } : {}}
              transition={{ delay: 1.1 }}
              className="mt-2 flex items-center gap-2 text-sm font-semibold text-kumkum-deep"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Kesari Bath has cashew. Blocked.
            </motion.p>
          </div>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={struck ? { opacity: 1, y: 0 } : {}}
            transition={{ ...SD_MOTION.card, delay: 1.6 }}
            className="mt-3 rounded-[22px] bg-paper p-4 shadow-slip ring-2 ring-leaf/40"
          >
            <p className="text-xs font-semibold text-leaf-deep">What the diner sees</p>
            <div className="mt-2 flex items-center gap-3">
              <SteelPlate menuItemId="mysore_pak" name="Mysore Pak" size={64} />
              <p lang="kn" className="text-lg leading-snug">ಸಿಹಿಗೆ Mysore Pak ಪ್ರಯತ್ನಿಸಿ. ಇದರಲ್ಲಿ ಬೀಜಗಳಿಲ್ಲ.</p>
            </div>
          </motion.div>
          <p className="mt-4 text-sm text-ink-3">This exact case came up in testing. It is now covered by an automated test.</p>
        </div>
      </div>
    </section>
  );
}

function TryIt() {
  const [qr, setQr] = useState<string | null>(null);
  const url = typeof window === 'undefined' ? '/table/4' : `${window.location.origin}/table/4`;
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#0F2A1D', light: '#FBFCFA' } }).then(setQr).catch(() => setQr(null));
  }, [url]);
  const screens = [
    { to: '/table/4', Icon: Smartphone, name: 'Table', who: "On the diner's phone", text: 'Pick a language, ask the assistant, check allergens, order, follow it, pay and rate.' },
    { to: '/staff', Icon: BellRing, name: 'Floor', who: 'For the floor staff', text: 'Table calls with allergy checks first, open orders, printable table QR codes and insights.' },
    { to: '/chef', Icon: ChefHat, name: 'Kitchen', who: 'On the kitchen wall', text: 'Tickets land with allergies in red. The cook replies Got it or Can’t do.' },
  ];
  return (
    <section id="try" data-tone="board" className="relative scroll-mt-16">
      <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-10">
        <div className="grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <ScrubText text="Three screens, in step with each other." className="font-wide max-w-[20ch] text-[clamp(2rem,4vw,3rem)] leading-tight font-bold" />
            <p className="mt-4 max-w-[52ch] text-lg text-page-muted">
              Order on one, and the other two update within seconds. Open them side by side, or scan the code to sit at table 4 on your own phone.
            </p>
          </div>
          <figure className="flex items-center gap-4 rounded-[28px] bg-paper p-3 pr-6 text-ink">
            {qr ? <img src={qr} alt="QR code that opens table 4" className="h-36 w-36 rounded-2xl" /> : <span className="h-36 w-36 rounded-2xl bg-steel" />}
            <figcaption>
              <p className="font-wide text-xl font-bold">Table 4</p>
              <p className="mt-1 max-w-[16ch] text-sm text-ink-2">Scan with your phone camera, on the same Wi-Fi as this laptop.</p>
            </figcaption>
          </figure>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {screens.map((s, i) => (
            <Link
              key={s.to}
              to={s.to}
              className={`group flex flex-col rounded-[30px] p-7 transition-transform duration-300 hover:-translate-y-1 ${i === 0 ? 'bg-turmeric text-ink' : 'bg-page-soft ring-1 ring-page hover:bg-page-strong'}`}
            >
              <s.Icon className="h-7 w-7" aria-hidden="true" />
              <p className={`mt-6 text-sm font-semibold ${i === 0 ? 'text-ink-2' : 'text-page-muted'}`}>{s.who}</p>
              <h3 className="font-wide mt-1 text-4xl font-bold">{s.name}</h3>
              <p className={`mt-3 flex-1 text-lg ${i === 0 ? '' : 'text-page-muted'}`}>{s.text}</p>
              <span className={`mt-6 inline-flex items-center gap-2 font-bold ${i === 0 ? '' : 'text-page-accent'}`}>
                Open {s.name.toLowerCase()} <ArrowUpRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function World() {
  const [active, setActive] = useState<string | null>(null);
  return (
    <section data-tone="board">
      <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-10">
        <ScrubText
          text="People can already order food by voice at home. At the restaurant table, someone still writes it down."
          className="font-wide max-w-[26ch] text-[clamp(2rem,4vw,3rem)] leading-tight font-bold"
        />
        <div className="mt-8 rounded-[32px] bg-chalk-board-2 p-4 ring-1 ring-chalk-line sm:p-6">
          <WorldMap active={active} />
        </div>
        <ul className="mt-6 grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-3">
          {MOVES.map((m) => (
            <li
              key={m.who}
              tabIndex={0}
              onMouseEnter={() => setActive(m.pin)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(m.pin)}
              onBlur={() => setActive(null)}
              className={`border-l-[3px] pl-4 outline-none focus-visible:bg-page-soft ${m.hot ? 'border-turmeric' : 'border-page'}`}
            >
              <h3 className="font-wide text-xl font-bold">{m.who}</h3>
              <p className="text-sm font-semibold text-page-muted">
                {m.where}, {m.when}
              </p>
              <p className="mt-1.5 text-page-muted">{m.what}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-[70ch] text-lg">
          Swiggy brought Sarvam's voice to ordering at home. SmartDine brings the same voice to the table: it hears the diner in their language, and the kitchen
          gets a clean ticket.
        </p>
        <p className="mt-4 text-sm text-page-muted">Selected public announcements, not exhaustive. Dots mark each company’s home region, approximately.</p>
      </div>
    </section>
  );
}

function Reviews() {
  const [data, setData] = useState<ReviewsPayload | null>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    fetchReviews().then(setData).catch(() => setData(null));
  }, []);
  if (!data || data.reviews.length === 0) return null;
  const dist = [5, 4, 3, 2, 1].map((n) => data.reviews.filter((r) => Math.round(r.rating) === n).length);
  const max = Math.max(1, ...dist);
  return (
    <section data-tone="steel">
      <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-10">
        <div className="grid gap-10 lg:grid-cols-[22rem_1fr]">
          <div>
            <ScrubText text="What diners say" className="font-wide text-[clamp(2rem,4vw,3rem)] leading-tight font-bold" />
            <div className="mt-6 flex items-center gap-5 rounded-[26px] bg-paper p-5 text-ink shadow-slip">
              <div className="text-center">
                <p className="font-wide text-5xl font-bold tnum">{(data.place.rating ?? 0).toFixed(1)}</p>
                <Stars value={data.place.rating ?? 0} />
                <p className="mt-1 text-sm text-ink-3 tnum">{data.place.total} reviews</p>
              </div>
              <div className="flex flex-1 flex-col gap-1.5" aria-hidden="true">
                {dist.map((c, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-ink-3">
                    <span className="w-2 tnum">{5 - i}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-steel-2">
                      <motion.span
                        className="block h-full rounded-full bg-turmeric-deep"
                        initial={{ width: reduce ? `${(c / max) * 100}%` : 0 }}
                        whileInView={{ width: `${(c / max) * 100}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, delay: 0.1 * i }}
                      />
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-4 text-sm text-page-muted">
              {data.source === 'google'
                ? 'Live reviews from the restaurant’s Google Maps listing.'
                : 'Sample reviews for the demo. With a Google Places key, the restaurant’s live Google Maps reviews show here and in the app.'}
            </p>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2">
            {data.reviews.slice(0, 4).map((r, i) => (
              <motion.li
                key={`${r.author}-${i}`}
                className="rounded-[24px] bg-paper p-5 text-ink shadow-slip"
                initial={reduce ? false : { opacity: 0, y: 30, rotate: i % 2 ? 1.5 : -1.5 }}
                whileInView={{ opacity: 1, y: 0, rotate: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ type: 'spring', stiffness: 140, damping: 18, delay: (i % 2) * 0.12 }}
              >
                <ReviewCard review={r} compact />
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function BuiltStop({ i, n, progress, children }: { i: number; n: number; progress: MotionValue<number>; children: ReactNode }) {
  const reduce = useReducedMotion();
  const at = i / (n - 1);
  const opacity = useTransform(progress, [Math.max(0, at - 0.25), at], [0.25, 1]);
  const y = useTransform(progress, [Math.max(0, at - 0.25), at], [18, 0]);
  return (
    <motion.li className="relative" style={reduce ? undefined : { opacity, y }}>
      {children}
    </motion.li>
  );
}

function Built() {
  const ref = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  // The line is drawn by scrolling, and each stop lights as the line reaches it
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.75'] });
  const parts = [
    { Icon: Ear, name: 'Hear', tech: 'Sarvam Saaras', text: 'Speech to text in six Indian languages, tuned with the menu’s dish names.' },
    { Icon: Sparkles, name: 'Understand', tech: 'Gemini', text: 'Recommends, explains dishes and edits the cart, answering in strict JSON.' },
    { Icon: ShieldCheck, name: 'Check', tech: 'Express server', text: 'Only real, available dishes. Server prices. Allergens and diet checked on every reply.' },
    { Icon: Database, name: 'Send', tech: 'Supabase realtime', text: 'The ticket reaches the kitchen display and the floor view within seconds.' },
    { Icon: Volume2, name: 'Speak', tech: 'Sarvam Bulbul', text: 'The reply is read aloud in the diner’s language, with prices said as rupees.' },
  ];
  return (
    <section data-tone="steel">
      <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-10">
        <ScrubText text="How one spoken order travels." className="font-wide max-w-[22ch] text-[clamp(2rem,4vw,3rem)] leading-tight font-bold" />
        <ol ref={ref} className="relative mt-12 grid gap-8 md:grid-cols-5 md:gap-5">
          <motion.span
            aria-hidden="true"
            className="absolute top-7 right-[10%] left-[1.75rem] hidden h-[3px] origin-left rounded-full bg-turmeric md:block"
            style={{ scaleX: reduce ? 1 : scrollYProgress }}
          />
          {parts.map((p, i) => (
            <BuiltStop key={p.name} i={i} n={parts.length} progress={scrollYProgress}>
              <span className="relative z-10 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-turmeric shadow-lift">
                <p.Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <h3 className="font-wide mt-4 text-xl font-bold">
                <span className="mr-1.5 text-turmeric-deep tnum">{i + 1}</span>
                {p.name}
              </h3>
              <p className="text-sm font-semibold text-leaf-deep">{p.tech}</p>
              <p className="mt-1.5 text-page-muted">{p.text}</p>
            </BuiltStop>
          ))}
        </ol>
        <p className="mt-10 flex items-start gap-2 text-page-muted">
          <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          Anything the assistant should not decide, such as a severe allergy, payment or help at the table, goes to a person on the floor view.
        </p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-page text-page-muted">
      <div className="mx-auto max-w-[1240px] px-5 py-12 text-sm sm:px-10">
        <p>Pain-point figures are vendor estimates (DineOpen, Petpooja) that we are validating with waiters.</p>
        {/* The photos are CC BY / CC BY-SA, which require crediting each photographer */}
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold hover:text-page">Dish photo credits</summary>
          <ul className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {Object.entries(DISH_PHOTO_CREDITS).map(([id, c]) => (
              <li key={id}>
                <a href={c.page} target="_blank" rel="noreferrer" className="underline decoration-page underline-offset-2 hover:text-page">
                  {c.title}
                </a>{' '}
                by {c.artist},{' '}
                <a href={c.licenseUrl} target="_blank" rel="noreferrer" className="underline decoration-page underline-offset-2 hover:text-page">
                  {c.license}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </footer>
  );
}

export function HomePage() {
  const { scrollYProgress } = useScroll();
  const bar = useSpring(scrollYProgress, { stiffness: 140, damping: 24 });
  const root = useRef<HTMLElement>(null);
  usePageTone(root);
  // The browser bar follows the wall while this page is open
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = meta?.content;
    if (meta) meta.content = '#1F3A2F';
    return () => {
      if (meta && before) meta.content = before;
    };
  }, []);
  return (
    <motion.main
      ref={root}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.page}
      className="page-tone relative isolate min-h-screen overflow-x-clip"
    >
      <ToneBackdrop />
      <motion.div style={{ scaleX: bar }} className="fixed top-0 right-0 left-0 z-50 h-1 origin-left bg-turmeric" aria-hidden="true" />
      <Nav />
      <Hero />
      <DishRibbon />
      <Pain />
      <Languages />
      <Safety />
      <TryIt />
      <World />
      <Reviews />
      <Built />
      <Footer />
    </motion.main>
  );
}
