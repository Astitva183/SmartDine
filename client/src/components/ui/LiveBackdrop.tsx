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
 * drawn from Indian food and tradition: the kolam on the wall, paisley block print, the
 * banana leaf a meal is served on, a thoranam of mango leaves, Athangudi floor tiles, a
 * lotus rangoli, bandhani dots, a stone jaali, and chalk food doodles at the kitchen pass.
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

/**
 * Pattern tiles from Indian homes, kitchens and textiles, each drawn in one colour.
 * w and h are the tile size in pixels.
 */
const TILES = {
  // The kolam drawn on a darshini wall: a loop around a dot, joined to its neighbours
  kolam: {
    w: 56,
    h: 56,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}' stroke-width='1.4' stroke-linecap='round'><path d='M28 6c12 0 22 10 22 22S40 50 28 50 6 40 6 28 16 6 28 6z'/><path d='M28 0v12M28 44v12M0 28h12M44 28h12'/></g><g fill='${c}'><circle cx='28' cy='28' r='1.8'/><circle cx='0' cy='0' r='1.8'/><circle cx='56' cy='0' r='1.8'/><circle cx='0' cy='56' r='1.8'/><circle cx='56' cy='56' r='1.8'/></g>`,
  },
  // Paisley (the mango, or manga), as block-printed on a tablecloth
  paisley: {
    w: 72,
    h: 72,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}' stroke-width='1.4' stroke-linecap='round'><path d='M30 58c-12 0-18-10-15-20 3-9 13-12 19-19 4-5 5-10 3-15 9 5 13 16 12 27-1 15-8 27-19 27z'/><path d='M30 50c-7 0-10-6-8-12 2-5 8-8 12-12'/></g><g fill='${c}'><circle cx='29' cy='42' r='2.2'/><circle cx='60' cy='12' r='1.6'/><circle cx='66' cy='19' r='1.1'/><circle cx='58' cy='62' r='1.4'/><circle cx='6' cy='8' r='1.1'/></g>`,
  },
  // The banana leaf a meal is served on: midrib and veins
  leaf: {
    w: 96,
    h: 96,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}' stroke-linecap='round'><path d='M12 84C20 46 46 18 84 12C78 50 50 78 12 84Z' stroke-width='1.4'/><path d='M12 84L84 12' stroke-width='1.2'/><path d='M30 66l-4-16M30 66l16 4M46 50l-4-16M46 50l16 4M62 34l-3-12M62 34l12 3' stroke-width='0.9'/></g>`,
  },
  // A thoranam over the door: mango leaves and marigolds strung on a cord
  thoranam: {
    w: 64,
    h: 48,
    draw: (c: string) =>
      `<path d='M0 6q16 8 32 0t32 0' fill='none' stroke='${c}' stroke-width='1.4'/><g fill='none' stroke='${c}' stroke-width='1.2'><path d='M16 10c-5 7-5 16 0 24 5-8 5-17 0-24z'/><path d='M16 12v18' stroke-width='0.7'/><circle cx='48' cy='12' r='4.5'/></g><g fill='${c}'><circle cx='48' cy='12' r='1.6'/><circle cx='48' cy='21' r='1.2'/></g>`,
  },
  // An Athangudi floor tile from Chettinad: a four-petal flower in a square
  athangudi: {
    w: 64,
    h: 64,
    draw: (c: string) =>
      `<rect x='1' y='1' width='62' height='62' fill='none' stroke='${c}' stroke-width='1'/><g fill='none' stroke='${c}' stroke-width='1.2'><ellipse cx='32' cy='21' rx='5' ry='10'/><ellipse cx='32' cy='43' rx='5' ry='10'/><ellipse cx='21' cy='32' rx='10' ry='5'/><ellipse cx='43' cy='32' rx='10' ry='5'/><path d='M1 13a12 12 0 0 0 12-12M51 1a12 12 0 0 0 12 12M63 51a12 12 0 0 0-12 12M13 63a12 12 0 0 0-12-12'/></g><circle cx='32' cy='32' r='3.5' fill='${c}'/>`,
  },
  // A lotus rangoli at the doorstep
  lotus: {
    w: 88,
    h: 88,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}' stroke-width='1.2'><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(0 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(45 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(90 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(135 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(180 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(225 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(270 44 44)'/><ellipse cx='44' cy='27' rx='5.5' ry='12' transform='rotate(315 44 44)'/><circle cx='44' cy='44' r='6'/></g><g fill='${c}'><circle cx='44' cy='44' r='1.8'/><circle cx='71.7' cy='55.5' r='1.6'/><circle cx='55.5' cy='71.7' r='1.6'/><circle cx='32.5' cy='71.7' r='1.6'/><circle cx='16.3' cy='55.5' r='1.6'/><circle cx='16.3' cy='32.5' r='1.6'/><circle cx='32.5' cy='16.3' r='1.6'/><circle cx='55.5' cy='16.3' r='1.6'/><circle cx='71.7' cy='32.5' r='1.6'/></g>`,
  },
  // Bandhani: the tie-dye dots of a Gujarati dupatta
  bandhani: {
    w: 30,
    h: 30,
    draw: (c: string) =>
      `<g fill='${c}'><circle cx='15' cy='9' r='1.7'/><circle cx='21' cy='15' r='1.7'/><circle cx='15' cy='21' r='1.7'/><circle cx='9' cy='15' r='1.7'/><circle cx='15' cy='15' r='0.9'/><circle cx='0' cy='0' r='1.2'/><circle cx='30' cy='0' r='1.2'/><circle cx='0' cy='30' r='1.2'/><circle cx='30' cy='30' r='1.2'/></g>`,
  },
  // A stone jaali screen: interlocking circles
  jaali: {
    w: 48,
    h: 48,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}' stroke-width='1'><circle cx='24' cy='24' r='24'/><circle cx='0' cy='0' r='24'/><circle cx='48' cy='0' r='24'/><circle cx='0' cy='48' r='24'/><circle cx='48' cy='48' r='24'/></g><circle cx='24' cy='24' r='2' fill='${c}'/>`,
  },
  // Chalk doodles at the pass: a chilli, a steaming tumbler of coffee, a curry leaf
  chalkFood: {
    w: 120,
    h: 120,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'><path d='M18 34c10-4 26 0 34 12-12-3-24-4-34-8z'/><path d='M18 36c-4-2-6-6-5-10'/><path d='M70 74h22l-3 24H73z'/><path d='M68 74h26'/><path d='M77 66c-3-4 3-6 0-10M85 66c-3-4 3-6 0-10'/><path d='M20 92c8-10 22-12 30-6-8 8-22 10-30 6zM20 92l30-6'/></g><g fill='${c}'><circle cx='62' cy='30' r='1.4'/><circle cx='102' cy='22' r='1.2'/><circle cx='48' cy='112' r='1.2'/><circle cx='106' cy='108' r='1.4'/></g>`,
  },
  // Steel thalis from above: rim, well and a katori
  plates: {
    w: 84,
    h: 84,
    draw: (c: string) =>
      `<g fill='none' stroke='${c}'><circle cx='42' cy='42' r='32' stroke-width='1.6'/><circle cx='42' cy='42' r='24' stroke-width='0.9'/><circle cx='52' cy='34' r='7' stroke-width='1.1'/></g>`,
  },
} as const;

const tileUrl = (name: keyof typeof TILES, c: string) => svg(TILES[name].w, TILES[name].h, TILES[name].draw(c));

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
    tile: 'paisley',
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
    tile: 'leaf',
    ink: 'rgba(20,90,51,0.075)',
    lit: 'rgba(30,122,70,0.5)',
    glow: 'rgba(255,255,255,0.85)',
    washes: [
      { color: 'rgba(255,255,255,0.7)', x: 0.2, y: 0.1, size: 460, depth: 26 },
      { color: 'rgba(244,180,0,0.12)', x: 0.85, y: 0.85, size: 420, depth: -30 },
    ],
  },
  order: {
    base: 'linear-gradient(180deg, #F2F1E7 0%, #EBEDE6 60%, #E5E9E3 100%)',
    tile: 'thoranam',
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
    tile: 'athangudi',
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
    tile: 'lotus',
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
    tile: 'bandhani',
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
    tile: 'jaali',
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
    tile: 'chalkFood',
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
    tile: 'leaf',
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
  const { w, h } = TILES[scene.tile];
  const tile = (c: string) => tileUrl(scene.tile, c);
  const pattern = { backgroundSize: `${w}px ${h}px`, ...(still ? {} : { backgroundPosition }) };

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
