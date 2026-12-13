import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';

interface TypewriterTextProps {
  text: string;
  /** Typing interval per character in ms */
  speedMs?: number;
  /** Initial delay before typing starts in ms */
  delayMs?: number;
  /** Wait until scrolled into view before typing */
  triggerOnView?: boolean;
  /** Keep blinking cursor visible after finishing */
  keepCursor?: boolean;
  /** Cursor color token class */
  cursorClassName?: string;
  className?: string;
}

/**
 * Character-by-character typewriter headline/label with a blinking cursor.
 * Renders full text on SSR and when prefers-reduced-motion is active.
 */
export function TypewriterText({
  text,
  speedMs = 26,
  delayMs = 0,
  triggerOnView = false,
  keepCursor = false,
  cursorClassName = 'bg-turmeric',
  className = '',
}: TypewriterTextProps) {
  const isServer = typeof window === 'undefined';
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });

  const immediateFull = isServer || Boolean(reduceMotion);
  const [count, setCount] = useState<number>(() => (immediateFull ? text.length : 0));
  const [done, setDone] = useState<boolean>(() => immediateFull);

  useEffect(() => {
    if (immediateFull || text.length === 0) {
      setCount(text.length);
      setDone(true);
      return;
    }

    if (triggerOnView && !inView) {
      return;
    }

    setCount(0);
    setDone(false);

    let intervalId: number | null = null;
    const startTimer = window.setTimeout(() => {
      let current = 0;
      intervalId = window.setInterval(() => {
        current += 1;
        setCount(current);
        if (current >= text.length) {
          if (intervalId !== null) window.clearInterval(intervalId);
          setDone(true);
        }
      }, speedMs);
    }, delayMs);

    return () => {
      window.clearTimeout(startTimer);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [text, speedMs, delayMs, triggerOnView, inView, immediateFull]);

  const visibleText = text.slice(0, count);
  const showCursor = !immediateFull && (!done || keepCursor);

  return (
    <span ref={ref} aria-label={text} className={`inline-block ${className}`}>
      <span aria-hidden="true">
        {visibleText}
        {showCursor && (
          <motion.span
            aria-hidden="true"
            animate={{ opacity: [1, 0, 1] }}
            transition={{ duration: 0.78, repeat: Infinity, ease: 'linear' }}
            className={`ml-[0.08em] inline-block h-[0.86em] w-[0.09em] min-w-[2.5px] translate-y-[0.08em] rounded-full align-baseline ${cursorClassName}`}
          />
        )}
      </span>
    </span>
  );
}

interface ScrollPopProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
  initialScale?: number;
  amount?: number;
}

/**
 * Reveals and pops elements into view with spring physics only once scrolled to.
 */
export function ScrollPop({
  children,
  className = '',
  delay = 0,
  yOffset = 32,
  initialScale = 0.92,
  amount = 0.14,
}: ScrollPopProps) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset, scale: initialScale }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount }}
      transition={{
        type: 'spring',
        stiffness: 310,
        damping: 25,
        mass: 0.85,
        delay,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Ambient drifting radial gradient orbs that give surfaces depth without hurting legibility.
 */
export function AmbientAura({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const reduceMotion = useReducedMotion();
  const isDark = tone === 'dark';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <motion.div
        animate={
          reduceMotion
            ? undefined
            : {
                x: [0, 32, -18, 0],
                y: [0, -24, 18, 0],
                scale: [1, 1.08, 0.96, 1],
              }
        }
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        className={`absolute -top-36 -left-32 h-[30rem] w-[30rem] rounded-full blur-[95px] ${
          isDark ? 'bg-turmeric/12' : 'bg-turmeric/18'
        }`}
      />
      <motion.div
        animate={
          reduceMotion
            ? undefined
            : {
                x: [0, -28, 20, 0],
                y: [0, 30, -22, 0],
                scale: [1, 0.95, 1.06, 1],
              }
        }
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
        className={`absolute top-1/3 -right-36 h-[32rem] w-[32rem] rounded-full blur-[105px] ${
          isDark ? 'bg-leaf/16' : 'bg-leaf/14'
        }`}
      />
      <motion.div
        animate={
          reduceMotion
            ? undefined
            : {
                x: [0, 20, -24, 0],
                y: [0, -16, 22, 0],
              }
        }
        transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
        className={`absolute -bottom-40 left-1/4 h-[26rem] w-[26rem] rounded-full blur-[100px] ${
          isDark ? 'bg-kumkum/10' : 'bg-turmeric/10'
        }`}
      />
    </div>
  );
}

/**
 * Animated equalizer graphic for voice-first cards & hero stage.
 */
export function AcousticMotionGraphic({
  bars = [0.35, 0.72, 0.52, 0.95, 0.64, 0.85, 0.42, 0.68, 0.36],
  barClassName = 'bg-turmeric',
  className = '',
}: {
  bars?: number[];
  barClassName?: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <div aria-hidden="true" className={`flex items-center gap-[4px] ${className}`}>
      {bars.map((peak, idx) => (
        <motion.span
          key={idx}
          initial={{ scaleY: 0.3 }}
          animate={
            reduceMotion
              ? { scaleY: peak }
              : {
                  scaleY: [0.26, peak, 0.34, Math.min(1, peak * 0.82), 0.26],
                }
          }
          transition={
            reduceMotion
              ? undefined
              : {
                  duration: 1.5 + (idx % 3) * 0.25,
                  repeat: Infinity,
                  delay: idx * 0.09,
                  ease: 'easeInOut',
                }
          }
          className={`h-6 w-[3.5px] origin-center rounded-full ${barClassName}`}
        />
      ))}
    </div>
  );
}

/**
 * Flowing light-packet track showing real-time data moving from floor to kitchen.
 */
export function SignalFlowTrack({ className = '' }: { className?: string }) {
  const reduceMotion = useReducedMotion();

  return (
    <div aria-hidden="true" className={`relative flex items-center overflow-hidden ${className}`}>
      <div className="h-[2px] w-full rounded-full bg-gradient-to-r from-turmeric/40 via-leaf/55 to-chalk-board/40" />
      {!reduceMotion && (
        <>
          <motion.span
            animate={{ x: ['-10%', '110%'], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-0 h-2.5 w-8 rounded-full bg-gradient-to-r from-transparent via-turmeric to-leaf blur-[1px]"
          />
          <motion.span
            animate={{ x: ['-10%', '110%'], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 2.2, delay: 1.1, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-0 h-2 w-2 rounded-full bg-turmeric shadow-[0_0_8px_rgba(244,180,0,0.8)]"
          />
        </>
      )}
    </div>
  );
}

export { SD_MOTION };
