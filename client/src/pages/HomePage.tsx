import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import QRCode from 'qrcode';
import type { ReviewsPayload } from '@smartdine/shared';
import { DISH_PHOTO_CREDITS } from '../data/dishPhotos';
import { SD_MOTION } from '../design-system/tokens';
import { LiveOrder } from '../components/home/LiveOrder';
import { LanguageStory } from '../components/home/LanguageTabs';
import { SteelPlate } from '../components/ui/SteelPlate';
import { useIntroDone, usePointerSprings, type PointerSprings } from '../components/intro/introKit';
import { ToneBackdrop, usePageTone } from '../components/home/PageTone';
import { DishRibbon, ScrubText } from '../components/home/ScrollType';
import { SafetyStory } from '../components/home/SafetyStory';
import { VoiceMoves } from '../components/home/MarketMap';
import { DealtReviews, LostTicket, OrderTrip, ScreensInStep } from '../components/home/SectionStories';
import { fetchReviews } from '../lib/dinerApi';

/*
 * The landing page. Each section makes one point, with at most one line under its title,
 * and gets room around it. The phone in the hero tells the story; the copy stays short.
 */

const HEADLINE = 'Ask the table what to eat.';

/** Shared rhythm: every section has the same width and generous vertical room */
function Section({ tone, id, className = '', children }: { tone: 'board' | 'steel' | 'paper'; id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} data-tone={tone} className={`relative scroll-mt-16 ${className}`}>
      <div className="mx-auto max-w-[1180px] px-6 py-24 sm:px-10 sm:py-32">{children}</div>
    </section>
  );
}

const TITLE = 'font-wide max-w-[20ch] text-balance text-[clamp(2.1rem,4.4vw,3.4rem)] leading-[1.05] font-bold tracking-[-0.02em]';
const LEDE = 'mt-5 max-w-[46ch] text-lg leading-relaxed text-page-muted sm:text-xl';

function Nav() {
  return (
    <header
      className="sticky top-0 z-40 backdrop-blur-md"
      style={{ backgroundColor: 'color-mix(in srgb, var(--page-bg) 78%, transparent)' }}
    >
      <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-6 py-4 sm:px-10">
        <Link to="/" className="flex items-baseline gap-3">
          <span lang="kn" className="font-kannada text-2xl leading-none font-bold text-page-accent">ನಮ್ಮ ದರ್ಶಿನಿ</span>
          <span className="hidden text-sm font-medium text-page-muted sm:inline">SmartDine</span>
        </Link>
        <nav className="flex items-center gap-1" aria-label="Screens">
          <Link to="/staff" className="hidden rounded-xl px-3.5 py-2 text-sm font-semibold hover:bg-page-soft sm:inline-block">Floor</Link>
          <Link to="/chef" className="rounded-xl px-3.5 py-2 text-sm font-semibold hover:bg-page-soft">Kitchen</Link>
          <Link to="/table/4" className="ml-1 rounded-xl bg-turmeric px-4 py-2 text-sm font-bold text-ink hover:brightness-105">Sit at table 4</Link>
        </nav>
      </div>
    </header>
  );
}

/* --------------------------------- hero --------------------------------- */

/** Two plates on the wall beside the phone, each at its own depth */
const HERO_PLATES = [
  { id: 'masala_dosa', name: 'Masala Dosa', size: 230, depth: 30, rise: -220, turn: 40, cls: 'top-[8%] right-[-6rem] hidden lg:block' },
  { id: 'idli_vada', name: 'Idli Vada', size: 96, depth: 16, rise: -90, turn: -50, cls: 'top-[4%] right-[36%] hidden xl:block' },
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

function Hero() {
  const ready = useIntroDone();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const pointer = usePointerSprings();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const words = HEADLINE.split(' ');

  // The phone leans toward the cursor, and sinks a little slower than the page as you scroll
  const tiltY = useTransform(pointer.nx, (v) => v * 8);
  const tiltX = useTransform(pointer.ny, (v) => v * -5);
  const phoneY = useTransform(scrollYProgress, [0, 1], [0, 80]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, 50]);

  const fadeIn = (delay: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: ready ? { opacity: 1, y: 0 } : {}, transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const } };

  return (
    <section ref={ref} data-tone="board" className="relative isolate">
      <div className="mx-auto grid min-h-[calc(100svh-4.5rem)] max-w-[1180px] items-center gap-16 px-6 pt-16 pb-24 sm:px-10 lg:grid-cols-[1.25fr_0.75fr] lg:gap-8 lg:pt-10">
        <motion.div style={reduce ? undefined : { y: copyY }}>
          <h1 data-hero-title data-hero-text={HEADLINE} className="font-wide text-[clamp(3rem,6.2vw,5.3rem)] leading-[0.95] font-bold tracking-[-0.03em]">
            <span className="sr-only">{HEADLINE}</span>
            <span aria-hidden="true">
              {words.map((w, i) => (
                <motion.span
                  key={i}
                  className="inline-block pr-[0.22em]"
                  initial={reduce ? false : { opacity: 0, y: '0.45em', filter: 'blur(6px)' }}
                  animate={ready ? { opacity: 1, y: 0, filter: 'blur(0px)' } : {}}
                  transition={{ duration: 0.65, delay: 0.06 * i, ease: [0.22, 1, 0.36, 1] }}
                >
                  {w}
                </motion.span>
              )).flatMap((el, i) => (i === 2 ? [el, <br key="br" className="hidden lg:block" />] : [el]))}
            </span>
          </h1>
          <motion.p {...fadeIn(0.5)} className="mt-8 max-w-[32ch] text-xl leading-snug text-page-muted sm:text-[1.45rem]">
            Diners scan the QR code and order by talking, in their own language. The kitchen gets a clean ticket.
          </motion.p>
          <motion.div {...fadeIn(0.7)} className="mt-11 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link to="/table/4" className="inline-flex h-14 items-center rounded-2xl bg-turmeric px-7 text-lg font-bold text-ink shadow-lift transition hover:brightness-105 active:scale-[0.98]">
              Sit at table 4
            </Link>
            <a href="#try" className="text-lg font-semibold underline decoration-page-accent decoration-2 underline-offset-[6px] hover:text-page-accent">
              Scan it on your phone
            </a>
          </motion.div>
        </motion.div>

        <motion.div className="relative" style={reduce ? undefined : { y: phoneY, rotateX: tiltX, rotateY: tiltY, transformPerspective: 1100 }}>
          <LiveOrder start={ready} />
        </motion.div>
      </div>
      {HERO_PLATES.map((p, i) => (
        <HeroPlate key={p.id} plate={p} pointer={pointer} progress={scrollYProgress} ready={ready} index={i} />
      ))}
    </section>
  );
}

/* ------------------------------- languages ------------------------------- */

function Languages() {
  return <LanguageStory title={<ScrubText text="Six languages. The kitchen still reads English." className={TITLE} />} />;
}

/* ---------------------------------- why ---------------------------------- */

function Why() {
  return (
    <Section tone="steel">
      <ScrubText text="Details get lost between the table and the kitchen." className={TITLE} />
      <LostTicket />
      <p className="mt-14 text-sm text-page-muted">Vendor estimates from DineOpen and Petpooja, which we are checking with waiters.</p>
    </Section>
  );
}

/* --------------------------------- world --------------------------------- */

function World() {
  return (
    <Section tone="board" id="world">
      <ScrubText text="The world is moving to voice." className={TITLE} />
      <p className={LEDE}>People already order by voice on phones, kiosks and apps. At the table, they still wait for a waiter.</p>
      <VoiceMoves />
    </Section>
  );
}

/* --------------------------------- try it -------------------------------- */

function TryIt() {
  const [qr, setQr] = useState<string | null>(null);
  const url = typeof window === 'undefined' ? '/table/4' : `${window.location.origin}/table/4`;
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#0F2A1D', light: '#FBFCFA' } }).then(setQr).catch(() => setQr(null));
  }, [url]);
  return (
    <Section tone="board" id="try">
      <ScreensInStep
        qr={qr}
        heading={
          <div>
            <ScrubText text="Three screens, always in step." className={TITLE} />
            <p className={LEDE}>Order on one and the other two update within seconds.</p>
          </div>
        }
      />
    </Section>
  );
}

/* -------------------------------- reviews -------------------------------- */

function Reviews() {
  const [data, setData] = useState<ReviewsPayload | null>(null);
  useEffect(() => {
    fetchReviews().then(setData).catch(() => setData(null));
  }, []);
  if (!data || data.reviews.length === 0) return null;
  return (
    <Section tone="steel">
      <DealtReviews data={data} title={<ScrubText text="What diners say" className={TITLE} />} />
      <p className="mt-8 text-sm text-page-muted">
        {data.source === 'google' ? 'Live reviews from the restaurant’s Google Maps listing.' : 'Sample reviews for the demo. Connect a Google Places key to show live ones.'}
      </p>
    </Section>
  );
}

/* --------------------------------- built --------------------------------- */

function Built() {
  return (
    <Section tone="steel" className="border-t border-page">
      <ScrubText text="How one spoken order travels." className={TITLE} />
      <OrderTrip />
    </Section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-page text-page-muted">
      <div className="mx-auto max-w-[1180px] px-6 py-12 text-sm sm:px-10">
        {/* The photos are CC BY / CC BY-SA, which require crediting each photographer */}
        <details>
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
      <Languages />
      <SafetyStory />
      <Why />
      <World />
      <TryIt />
      <Reviews />
      <Built />
      <Footer />
    </motion.main>
  );
}
