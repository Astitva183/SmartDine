import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';

/** Props every intro receives from the shell. */
export interface IntroProps {
  /** Call once the intro has fully left the screen. */
  onDone: () => void;
}

export interface PointerSprings {
  /** -1..1 across the viewport, springy: for parallax */
  nx: MotionValue<number>;
  ny: MotionValue<number>;
  /** Pixel position, springy: for spotlights */
  px: MotionValue<number>;
  py: MotionValue<number>;
}

/** Cursor (or touch) position as springs. Starts at the centre so nothing jumps on load. */
export function usePointerSprings(): PointerSprings {
  const rawX = useMotionValue(typeof window === 'undefined' ? 0 : window.innerWidth / 2);
  const rawY = useMotionValue(typeof window === 'undefined' ? 0 : window.innerHeight * 0.45);
  const px = useSpring(rawX, { stiffness: 120, damping: 22, mass: 0.6 });
  const py = useSpring(rawY, { stiffness: 120, damping: 22, mass: 0.6 });
  const nx = useTransform(px, (v) => (typeof window === 'undefined' ? 0 : (v / window.innerWidth) * 2 - 1));
  const ny = useTransform(py, (v) => (typeof window === 'undefined' ? 0 : (v / window.innerHeight) * 2 - 1));

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [rawX, rawY]);

  return { nx, ny, px, py };
}

/** Moves its children against the cursor; bigger depth reads as closer. */
export function Parallax({
  pointer,
  depth,
  className = '',
  style,
  children,
}: {
  pointer: PointerSprings;
  depth: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const x = useTransform(pointer.nx, (v) => v * -depth);
  const y = useTransform(pointer.ny, (v) => v * -depth);
  return (
    <motion.div className={className} style={{ ...style, x, y }}>
      {children}
    </motion.div>
  );
}

/** A soft light that follows the cursor. */
export function Spotlight({
  pointer,
  color,
  size = 520,
  className = '',
}: {
  pointer: PointerSprings;
  color: string;
  size?: number;
  className?: string;
}) {
  const background = useMotionTemplate`radial-gradient(${size}px circle at ${pointer.px}px ${pointer.py}px, ${color}, transparent 70%)`;
  return <motion.div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`} style={{ background }} />;
}

export const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

export function Grain({ opacity = 0.16 }: { opacity?: number }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 mix-blend-overlay"
      style={{ backgroundImage: GRAIN, opacity }}
    />
  );
}

/** Esc, Enter or Space skip; a visible button does too. */
export function useSkipKeys(onSkip: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') onSkip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSkip, enabled]);
}

export function SkipButton({ onSkip, hidden, tone }: { onSkip: () => void; hidden: boolean; tone: 'light' | 'dark' }) {
  return (
    <motion.button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSkip();
      }}
      className={`absolute bottom-[5vh] left-1/2 z-20 min-h-11 -translate-x-1/2 rounded-xl px-4 font-medium ${
        tone === 'dark' ? 'text-paper/55 hover:bg-white/10 hover:text-paper' : 'text-ink/60 hover:bg-ink/10 hover:text-ink'
      }`}
      initial={{ opacity: 0 }}
      animate={{ opacity: hidden ? 0 : 1 }}
      transition={{ delay: hidden ? 0 : 0.8 }}
    >
      Skip intro
    </motion.button>
  );
}

/** Schedules beats at fixed times from mount. */
export function useBeats<B extends string>(schedule: [number, B][], setBeat: (b: B) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const timers = schedule.map(([at, beat]) => window.setTimeout(() => setBeat(beat), at));
    return () => timers.forEach((t) => window.clearTimeout(t));
    // The schedule is a constant per intro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}

/**
 * False while a screen's intro is playing, true once it has finished (or when none plays).
 * Screens use it to hold their entrance until the intro hands over.
 */
export function useIntroDone() {
  const [done, setDone] = useState(
    () => typeof document === 'undefined' || document.documentElement.dataset.intro !== 'on'
  );
  useEffect(() => {
    const el = document.documentElement;
    const check = () => setDone(el.dataset.intro !== 'on');
    check();
    const mo = new MutationObserver(check);
    mo.observe(el, { attributes: true, attributeFilter: ['data-intro'] });
    return () => mo.disconnect();
  }, []);
  return done;
}
