import { useEffect, type RefObject } from 'react';
import { motion, useMotionTemplate, useScroll, useTransform } from 'motion/react';
import { usePointerSprings } from '../intro/introKit';

/**
 * One wall behind the whole landing page. Each section says which tone it wants with
 * data-tone; as a section's top edge passes the lower part of the screen, the wall and the
 * text colour blend into its tone over a short stretch of scrolling, instead of cutting at
 * the section edge.
 */

export type ToneName = 'board' | 'steel' | 'paper';

interface Tone {
  bg: [number, number, number];
  fg: [number, number, number];
  muted: [number, number, number];
  accent: [number, number, number];
  dark: number;
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const TONES: Record<ToneName, Tone> = {
  // The painted green wall of a darshini, chalk text, turmeric accents
  board: { bg: hex('#1F3A2F'), fg: hex('#EEF2EA'), muted: hex('#A9BDB1'), accent: hex('#F4B400'), dark: 1 },
  // Steel counter, ink text, leaf accents (turmeric is too pale to read on steel)
  steel: { bg: hex('#E8ECE8'), fg: hex('#0F2A1D'), muted: hex('#3D5247'), accent: hex('#145A33'), dark: 0 },
  paper: { bg: hex('#F4F6F3'), fg: hex('#0F2A1D'), muted: hex('#3D5247'), accent: hex('#145A33'), dark: 0 },
};

const mix = (a: [number, number, number], b: [number, number, number], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as [number, number, number];
const rgb = (c: [number, number, number], alpha = 1) => (alpha === 1 ? `rgb(${c[0]} ${c[1]} ${c[2]})` : `rgb(${c[0]} ${c[1]} ${c[2]} / ${alpha})`);
/** Relative luminance, as WCAG defines it */
const luminance = (c: [number, number, number]) => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Half the scroll distance, as a share of the screen height, over which two tones blend */
const BAND = 0.17;

/** Drives the --page-* variables on the root element from the scroll position. */
export function usePageTone(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let stops: { top: number; tone: Tone }[] = [];
    let raf = 0;

    const paint = () => {
      raf = 0;
      if (!stops.length) return;
      const vh = window.innerHeight;
      // The blend is centred when a section's top is 62% of the way down the screen
      const line = window.scrollY + vh * 0.62;
      const band = vh * BAND;
      let from = stops[0].tone;
      let to = from;
      let t = 0;
      for (let i = 1; i < stops.length; i++) {
        const edge = stops[i].top;
        if (line >= edge + band) {
          from = stops[i].tone;
          to = from;
          continue;
        }
        if (line > edge - band) {
          to = stops[i].tone;
          t = smooth(edge - band, edge + band, line);
        }
        break;
      }
      const bg = mix(from.bg, to.bg, t);
      // Text flips quickly, at the wall lightness where light and dark text read equally well
      const flip = smooth(0.17, 0.23, luminance(bg));
      const tt = from.dark === to.dark ? t : from.dark > to.dark ? flip : 1 - flip;
      const fg = mix(from.fg, to.fg, tt);
      const s = el.style;
      s.setProperty('--page-bg', rgb(bg));
      s.setProperty('--page-fg', rgb(fg));
      s.setProperty('--page-muted', rgb(mix(from.muted, to.muted, tt)));
      s.setProperty('--page-accent', rgb(mix(from.accent, to.accent, tt)));
      s.setProperty('--page-soft', rgb(fg, 0.08));
      s.setProperty('--page-strong', rgb(fg, 0.14));
      s.setProperty('--page-line', rgb(fg, 0.18));
      s.setProperty('--page-dark', String(from.dark + (to.dark - from.dark) * t));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const measure = () => {
      const y = window.scrollY;
      const vh = window.innerHeight;
      // A section near the very bottom (the footer) still gets its full tone by the end of the page
      const lastLine = document.documentElement.scrollHeight - vh + vh * 0.62 - vh * BAND;
      stops = Array.from(el.querySelectorAll<HTMLElement>('[data-tone]')).map((s) => ({
        top: Math.min(s.getBoundingClientRect().top + y, lastLine),
        tone: TONES[s.dataset.tone as ToneName] ?? TONES.steel,
      }));
      schedule();
    };

    measure();
    // Sections change height as fonts, photos and reviews arrive
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [root]);
}

const KOLAM_CHALK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='%23EEF2EA' stroke-opacity='0.075' stroke-width='1.4' stroke-linecap='round'%3E%3Cpath d='M28 6c12 0 22 10 22 22S40 50 28 50 6 40 6 28 16 6 28 6z'/%3E%3Cpath d='M28 0v12M28 44v12M0 28h12M44 28h12'/%3E%3C/g%3E%3Cg fill='%23EEF2EA' fill-opacity='0.16'%3E%3Ccircle cx='28' cy='28' r='1.8'/%3E%3Ccircle cx='0' cy='0' r='1.8'/%3E%3Ccircle cx='56' cy='0' r='1.8'/%3E%3Ccircle cx='0' cy='56' r='1.8'/%3E%3Ccircle cx='56' cy='56' r='1.8'/%3E%3C/g%3E%3C/svg%3E\")";
const KOLAM_INK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cpath d='M28 6c12 0 22 10 22 22S40 50 28 50 6 40 6 28 16 6 28 6z' fill='none' stroke='%230F2A1D' stroke-opacity='0.05' stroke-width='1.2'/%3E%3Ccircle cx='28' cy='28' r='1.5' fill='%230F2A1D' fill-opacity='0.1'/%3E%3C/svg%3E\")";

/**
 * The wall itself: its colour, the kolam drawn on it (chalk when dark, faint ink when
 * light), and a warm lamp that follows the cursor. The kolam drifts slower than the page as
 * you scroll and leans away from the cursor, so the wall reads as a surface behind the content.
 */
export function ToneBackdrop() {
  const pointer = usePointerSprings();
  const { scrollY } = useScroll();
  const driftY = useTransform(scrollY, (v) => -v * 0.22);
  const leanX = useTransform(pointer.nx, (v) => v * -14);
  const leanY = useTransform(pointer.ny, (v) => v * -14);
  const posY = useTransform([driftY, leanY], ([a, b]: number[]) => a + b);
  const backgroundPosition = useMotionTemplate`${leanX}px ${posY}px`;
  const lamp = useMotionTemplate`radial-gradient(560px circle at ${pointer.px}px ${pointer.py}px, rgba(244, 180, 0, 0.16), transparent 70%)`;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" style={{ backgroundColor: 'var(--page-bg)' }}>
      <motion.div className="absolute inset-0" style={{ backgroundImage: KOLAM_CHALK, backgroundSize: '56px 56px', backgroundPosition, opacity: 'var(--page-dark)' }} />
      <motion.div className="absolute inset-0" style={{ backgroundImage: KOLAM_INK, backgroundSize: '56px 56px', backgroundPosition, opacity: 'calc(1 - var(--page-dark))' }} />
      {/* Light from the pass and a leaf glow low down, only on the green wall */}
      <div
        className="absolute inset-0"
        style={{
          opacity: 'var(--page-dark)',
          background:
            'radial-gradient(ellipse 70% 50% at 85% 0%, rgba(244,180,0,0.13), transparent 60%), radial-gradient(ellipse 60% 50% at 0% 100%, rgba(30,122,70,0.32), transparent 65%)',
        }}
      />
      <motion.div className="absolute inset-0" style={{ background: lamp, opacity: 'calc(0.35 + 0.65 * var(--page-dark))' }} />
    </div>
  );
}
