import { useEffect, useRef } from 'react';
import {
  AnimatePresence,
  motion,
  useAnimationFrame,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';

/**
 * The wall behind each screen. Every screen, and every tab inside one, gets its own scene,
 * drawn from the darshini itself: the kolam on the wall, steel plates, kitchen tickets,
 * the red-oxide floor, the chalkboard at the pass.
 *
 * All of them answer the cursor the same way: a soft light follows it and lights up the
 * pattern around it, and blurred colour washes drift against it at different depths. On a
 * phone, where there is no cursor, the light wanders slowly on its own and jumps to a touch.
 * With reduced motion, the pattern and light stay still.
 */

export type SceneName =
  | 'welcome'
  | 'ask'
  | 'menu'
  | 'order'
  | 'floor-calls'
  | 'floor-orders'
  | 'floor-tables'
  | 'floor-insights'
  | 'kitchen-tickets'
  | 'kitchen-menu';

const svg = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;

/** Pattern tiles, each drawn in one colour */
const TILES = {
  // The kolam drawn on a darshini wall: a loop around a dot, joined to its neighbours
  kolam: (c: string) =>
    svg(
      56,
      56,
      `<g fill='none' stroke='${c}' stroke-width='1.4' stroke-linecap='round'><path d='M28 6c12 0 22 10 22 22S40 50 28 50 6 40 6 28 16 6 28 6z'/><path d='M28 0v12M28 44v12M0 28h12M44 28h12'/></g><g fill='${c}'><circle cx='28' cy='28' r='1.8'/><circle cx='0' cy='0' r='1.8'/><circle cx='56' cy='0' r='1.8'/><circle cx='0' cy='56' r='1.8'/><circle cx='56' cy='56' r='1.8'/></g>`
    ),
  // Sound rings, for the tab where the diner talks to the assistant
  ripples: (c: string) =>
    svg(
      140,
      140,
      `<g fill='none' stroke='${c}' stroke-width='1.3'><circle cx='70' cy='70' r='12'/><circle cx='70' cy='70' r='30'/><circle cx='70' cy='70' r='48'/><circle cx='0' cy='0' r='20'/><circle cx='140' cy='0' r='20'/><circle cx='0' cy='140' r='20'/><circle cx='140' cy='140' r='20'/></g><circle cx='70' cy='70' r='2.2' fill='${c}'/>`
    ),
  // Steel thalis from above: rim, well and a katori
  plates: (c: string) =>
    svg(
      84,
      84,
      `<g fill='none' stroke='${c}'><circle cx='42' cy='42' r='32' stroke-width='1.6'/><circle cx='42' cy='42' r='24' stroke-width='0.9'/><circle cx='52' cy='34' r='7' stroke-width='1.1'/></g>`
    ),
  // Rows of a kitchen ticket, torn off in dashes
  ticket: (c: string) => svg(48, 26, `<path d='M2 24.5h20M28 24.5h10' stroke='${c}' stroke-width='1.4' stroke-linecap='round'/><circle cx='44' cy='24.5' r='1.3' fill='${c}'/>`),
  // Red-oxide floor tiles, laid on the diagonal
  floor: (c: string) =>
    svg(64, 64, `<path d='M32 3L61 32L32 61L3 32Z' fill='none' stroke='${c}' stroke-width='1.2'/><path d='M32 22L42 32L32 42L22 32Z' fill='${c}' fill-opacity='0.5'/>`),
  // Tickets hanging on the rail
  rail: (c: string) =>
    svg(
      72,
      96,
      `<g fill='none' stroke='${c}' stroke-width='1.2' stroke-linecap='round'><rect x='14' y='14' width='30' height='40' rx='3' transform='rotate(-4 29 34)'/><path d='M20 26h16M20 33h12M20 40h14' transform='rotate(-4 29 34)'/></g><path d='M0 8h72' stroke='${c}' stroke-width='1.6'/>`
    ),
  // QR-like squares, for the table QR codes tab
  matrix: (c: string) =>
    svg(
      48,
      48,
      `<g fill='${c}'><rect x='4' y='4' width='5' height='5'/><rect x='14' y='4' width='5' height='5'/><rect x='34' y='9' width='5' height='5'/><rect x='9' y='19' width='5' height='5'/><rect x='24' y='19' width='5' height='5'/><rect x='39' y='24' width='5' height='5'/><rect x='4' y='34' width='5' height='5'/><rect x='19' y='34' width='5' height='5'/><rect x='29' y='39' width='5' height='5'/></g>`
    ),
  // Graph paper, for the insights tab
  graph: (c: string) =>
    svg(40, 40, `<path d='M0 .5h40M.5 0v40' stroke='${c}' stroke-width='1'/><path d='M0 20.5h40M20.5 0v40' stroke='${c}' stroke-width='0.6' stroke-dasharray='2 3'/>`),
  // Chalk marks on the kitchen wall: tallies, crosses and a stray swirl
  chalk: (c: string) =>
    svg(
      96,
      96,
      `<g fill='none' stroke='${c}' stroke-width='1.6' stroke-linecap='round'><path d='M12 22l3 -10M18 22l3 -10M24 22l3 -10M10 18l20 -3'/><path d='M62 16l8 8M70 16l-8 8'/><path d='M30 66c6 -8 14 8 20 0s14 8 20 0'/><path d='M78 74h8'/></g><g fill='${c}'><circle cx='50' cy='40' r='1.4'/><circle cx='14' cy='80' r='1.2'/><circle cx='86' cy='48' r='1'/></g>`
    ),
} as const;

interface Wash {
  color: string;
  /** Position as a share of the screen */
  x: number;
  y: number;
  size: number;
  /** How far it moves against the cursor; negative moves with it */
  depth: number;
}

interface Scene {
  base: string;
  tile: keyof typeof TILES;
  size: number;
  /** The pattern everywhere, faint */
  ink: string;
  /** The pattern where the light falls */
  lit: string;
  glow: string;
  washes: Wash[];
}

const SCENES: Record<SceneName, Scene> = {
  welcome: {
    base: 'radial-gradient(120% 80% at 50% 0%, #2B4A3B 0%, #1F3A2F 55%, #162B22 100%)',
    tile: 'kolam',
    size: 56,
    ink: 'rgba(238,242,234,0.075)',
    lit: 'rgba(244,180,0,0.6)',
    glow: 'rgba(244,180,0,0.16)',
    washes: [
      { color: 'rgba(30,122,70,0.5)', x: 0.05, y: 0.9, size: 560, depth: 36 },
      { color: 'rgba(244,180,0,0.16)', x: 0.92, y: 0.06, size: 460, depth: -26 },
    ],
  },
  ask: {
    base: 'linear-gradient(180deg, #DCE8E0 0%, #E6ECE7 42%, #EDF0EA 100%)',
    tile: 'ripples',
    size: 140,
    ink: 'rgba(15,42,29,0.055)',
    lit: 'rgba(30,122,70,0.42)',
    glow: 'rgba(30,122,70,0.13)',
    washes: [
      { color: 'rgba(30,122,70,0.16)', x: 0.1, y: 0.25, size: 420, depth: 30 },
      { color: 'rgba(244,180,0,0.14)', x: 0.9, y: 0.75, size: 380, depth: -22 },
    ],
  },
  menu: {
    base: 'linear-gradient(160deg, #EEF1EE 0%, #E2E7E3 55%, #D9E0DB 100%)',
    tile: 'plates',
    size: 84,
    ink: 'rgba(15,42,29,0.065)',
    lit: 'rgba(15,42,29,0.3)',
    glow: 'rgba(255,255,255,0.85)',
    washes: [
      { color: 'rgba(255,255,255,0.7)', x: 0.2, y: 0.1, size: 460, depth: 26 },
      { color: 'rgba(244,180,0,0.12)', x: 0.85, y: 0.85, size: 420, depth: -30 },
    ],
  },
  order: {
    base: 'linear-gradient(180deg, #F2F1E7 0%, #EBEDE6 60%, #E5E9E3 100%)',
    tile: 'ticket',
    size: 48,
    ink: 'rgba(15,42,29,0.08)',
    lit: 'rgba(201,143,0,0.65)',
    glow: 'rgba(244,180,0,0.18)',
    washes: [
      { color: 'rgba(244,180,0,0.18)', x: 0.85, y: 0.15, size: 420, depth: 28 },
      { color: 'rgba(30,122,70,0.12)', x: 0.1, y: 0.8, size: 440, depth: -24 },
    ],
  },
  'floor-calls': {
    base: 'linear-gradient(180deg, #F3EAE6 0%, #EDE7E3 50%, #E7E5E1 100%)',
    tile: 'floor',
    size: 64,
    ink: 'rgba(158,26,44,0.075)',
    lit: 'rgba(200,36,58,0.42)',
    glow: 'rgba(200,36,58,0.1)',
    washes: [
      { color: 'rgba(200,36,58,0.12)', x: 0.88, y: 0.12, size: 520, depth: 30 },
      { color: 'rgba(244,180,0,0.14)', x: 0.08, y: 0.85, size: 460, depth: -26 },
    ],
  },
  'floor-orders': {
    base: 'linear-gradient(180deg, #E5ECE7 0%, #E1E8E3 50%, #DAE3DD 100%)',
    tile: 'rail',
    size: 72,
    ink: 'rgba(20,90,51,0.08)',
    lit: 'rgba(30,122,70,0.45)',
    glow: 'rgba(30,122,70,0.12)',
    washes: [
      { color: 'rgba(30,122,70,0.16)', x: 0.1, y: 0.15, size: 480, depth: 28 },
      { color: 'rgba(255,255,255,0.6)', x: 0.85, y: 0.8, size: 420, depth: -22 },
    ],
  },
  'floor-tables': {
    base: 'linear-gradient(180deg, #EEEEE6 0%, #E8EAE4 100%)',
    tile: 'matrix',
    size: 48,
    ink: 'rgba(15,42,29,0.06)',
    lit: 'rgba(15,42,29,0.34)',
    glow: 'rgba(244,180,0,0.17)',
    washes: [
      { color: 'rgba(244,180,0,0.17)', x: 0.15, y: 0.2, size: 460, depth: 30 },
      { color: 'rgba(30,122,70,0.1)', x: 0.88, y: 0.82, size: 440, depth: -24 },
    ],
  },
  'floor-insights': {
    base: 'linear-gradient(180deg, #E3EBE8 0%, #DFE7E4 50%, #D8E2DE 100%)',
    tile: 'graph',
    size: 40,
    ink: 'rgba(20,90,51,0.08)',
    lit: 'rgba(30,122,70,0.5)',
    glow: 'rgba(30,122,70,0.13)',
    washes: [
      { color: 'rgba(30,122,70,0.14)', x: 0.85, y: 0.2, size: 500, depth: 28 },
      { color: 'rgba(200,36,58,0.07)', x: 0.1, y: 0.85, size: 420, depth: -24 },
    ],
  },
  'kitchen-tickets': {
    base: 'radial-gradient(120% 90% at 50% 0%, #2B4A3B 0%, #1F3A2F 50%, #13251C 100%)',
    tile: 'chalk',
    size: 96,
    ink: 'rgba(238,242,234,0.07)',
    lit: 'rgba(238,242,234,0.5)',
    glow: 'rgba(255,170,70,0.2)',
    washes: [
      { color: 'rgba(255,170,70,0.14)', x: 0.5, y: 0.0, size: 620, depth: 24 },
      { color: 'rgba(30,122,70,0.4)', x: 0.05, y: 0.95, size: 520, depth: -30 },
    ],
  },
  'kitchen-menu': {
    base: 'radial-gradient(120% 90% at 50% 0%, #2A4639 0%, #1D372C 50%, #12241B 100%)',
    tile: 'plates',
    size: 84,
    ink: 'rgba(238,242,234,0.065)',
    lit: 'rgba(244,180,0,0.5)',
    glow: 'rgba(244,180,0,0.16)',
    washes: [
      { color: 'rgba(244,180,0,0.14)', x: 0.9, y: 0.1, size: 520, depth: 28 },
      { color: 'rgba(30,122,70,0.38)', x: 0.08, y: 0.9, size: 520, depth: -26 },
    ],
  },
};

interface LivePointer {
  px: MotionValue<number>;
  py: MotionValue<number>;
  nx: MotionValue<number>;
  ny: MotionValue<number>;
}

/** Cursor position as springs; with no mouse, it drifts on its own and follows touches. */
function useLivePointer(still: boolean): LivePointer {
  const w = () => (typeof window === 'undefined' ? 1 : window.innerWidth);
  const h = () => (typeof window === 'undefined' ? 1 : window.innerHeight);
  const rawX = useMotionValue(w() * 0.5);
  const rawY = useMotionValue(h() * 0.38);
  const px = useSpring(rawX, { stiffness: 90, damping: 20, mass: 0.7 });
  const py = useSpring(rawY, { stiffness: 90, damping: 20, mass: 0.7 });
  const nx = useTransform(px, (v) => (v / w()) * 2 - 1);
  const ny = useTransform(py, (v) => (v / h()) * 2 - 1);
  const lastMove = useRef(0);
  const hasMouse = useRef(false);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') hasMouse.current = true;
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      lastMove.current = performance.now();
    };
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      rawX.set(t.clientX);
      rawY.set(t.clientY);
      lastMove.current = performance.now();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('touchmove', onTouch);
    };
  }, [rawX, rawY]);

  // A mouse that rests keeps the light where it is; a phone's light wanders when left alone
  useAnimationFrame((time) => {
    if (still || hasMouse.current || performance.now() - lastMove.current < 2500) return;
    rawX.set(w() * (0.5 + 0.34 * Math.sin(time / 4300)));
    rawY.set(h() * (0.42 + 0.24 * Math.sin(time / 3100 + 1.2)));
  });

  return { px, py, nx, ny };
}

function WashBlob({ wash, pointer, still, index }: { wash: Wash; pointer: LivePointer; still: boolean; index: number }) {
  const x = useTransform(pointer.nx, (v) => v * -wash.depth);
  const y = useTransform(pointer.ny, (v) => v * -wash.depth);
  return (
    <motion.div
      className="absolute rounded-full blur-3xl"
      style={{
        left: `${wash.x * 100}%`,
        top: `${wash.y * 100}%`,
        width: wash.size,
        height: wash.size,
        marginLeft: -wash.size / 2,
        marginTop: -wash.size / 2,
        background: wash.color,
        ...(still ? {} : { x, y }),
      }}
      animate={still ? undefined : { scale: [1, 1.12, 1] }}
      transition={{ duration: 9 + index * 3, repeat: Infinity, ease: 'easeInOut' }}
    />
  );
}

function SceneLayers({ scene, pointer, still }: { scene: Scene; pointer: LivePointer; still: boolean }) {
  const { scrollY } = useScroll();
  // The pattern sits a little behind the page: it scrolls slower and leans away from the cursor
  const drift = useTransform(scrollY, (v) => -v * 0.12);
  const leanX = useTransform(pointer.nx, (v) => v * -12);
  const leanY = useTransform(pointer.ny, (v) => v * -12);
  const posY = useTransform([drift, leanY], ([a, b]: number[]) => a + b);
  const backgroundPosition = useMotionTemplate`${leanX}px ${posY}px`;
  const lens = useMotionTemplate`radial-gradient(230px circle at ${pointer.px}px ${pointer.py}px, #000 0%, rgba(0,0,0,0.55) 45%, transparent 100%)`;
  const glow = useMotionTemplate`radial-gradient(520px circle at ${pointer.px}px ${pointer.py}px, ${scene.glow}, transparent 70%)`;
  const tile = TILES[scene.tile];
  const pattern = { backgroundSize: `${scene.size}px ${scene.size}px`, ...(still ? {} : { backgroundPosition }) };

  return (
    <>
      <div className="absolute inset-0" style={{ background: scene.base }} />
      {scene.washes.map((w, i) => (
        <WashBlob key={i} wash={w} pointer={pointer} still={still} index={i} />
      ))}
      <motion.div className="absolute inset-0" style={{ backgroundImage: tile(scene.ink), ...pattern }} />
      {!still && (
        <>
          <motion.div className="absolute inset-0" style={{ background: glow }} />
          {/* The same pattern, brighter, only where the light falls */}
          <motion.div
            className="absolute inset-0"
            style={{ backgroundImage: tile(scene.lit), ...pattern, maskImage: lens, WebkitMaskImage: lens }}
          />
        </>
      )}
    </>
  );
}

/** Fixed behind the screen's content; put it first inside a `relative isolate` root. */
export function LiveBackdrop({ scene }: { scene: SceneName }) {
  const still = Boolean(useReducedMotion());
  const pointer = useLivePointer(still);
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* Changing tab cross-fades one wall into the next */}
      <AnimatePresence initial={false}>
        <motion.div
          key={scene}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        >
          <SceneLayers scene={SCENES[scene]} pointer={pointer} still={still} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
