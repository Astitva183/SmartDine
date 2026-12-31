import { AnimatePresence, motion } from 'motion/react';
import type { SceneName } from './LiveBackdrop';

/*
 * The surface of the phone's screen in the desktop phone frame. The wall outside carries
 * the busy pattern; the screen stays calm: a lit surface in the tab's colour, with one large
 * line drawing on it, faint, like the watermark on a darshini menu card.
 *
 *   Ask    a lotus rangoli, half off the corner, where the conversation happens
 *   Menu   a banana leaf, the plate a meal is served on
 *   Order  a thoranam of mango leaves and marigolds, hung under the header
 *
 * The surfaces are translucent: the screen is still frosted glass over the wall (the user
 * asked for translucency inside the phone), the tint only gives each tab its own light.
 * The drawings sit at 6 to 16 percent strength so white cards and text on them still read.
 */

type Screen = 'ask' | 'menu' | 'order';

const SURFACE: Record<Screen, string> = {
  ask: 'linear-gradient(180deg, rgba(220,236,225,0.72) 0%, rgba(232,240,233,0.6) 45%, rgba(240,243,236,0.55) 100%)',
  menu: 'linear-gradient(170deg, rgba(240,243,239,0.7) 0%, rgba(231,236,231,0.6) 50%, rgba(222,230,224,0.62) 100%)',
  order: 'radial-gradient(120% 45% at 50% 0%, rgba(244,180,0,0.2), transparent 70%), linear-gradient(180deg, rgba(242,242,232,0.68) 0%, rgba(236,239,234,0.6) 100%)',
};

/** Light falling on the screen from under the header, the same on every tab */
const LIGHT = 'radial-gradient(90% 32% at 50% 0%, rgba(255,255,255,0.8), transparent 72%)';

const toScreen = (scene: SceneName): Screen => (scene === 'menu' || scene === 'order' ? scene : 'ask');

export function ScreenScene({ scene }: { scene: SceneName }) {
  const screen = toScreen(scene);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <AnimatePresence initial={false}>
        <motion.div
          key={screen}
          className="absolute inset-0"
          style={{ background: SURFACE[screen] }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          {screen === 'ask' && <Rangoli className="absolute -right-[120px] bottom-[60px] h-[440px] w-[440px] text-leaf" />}
          {screen === 'menu' && <BananaLeaf className="absolute top-[40px] -right-[150px] h-[700px] w-[350px] rotate-[-22deg] text-leaf" />}
          {screen === 'order' && <Thoranam className="absolute top-[98px] left-0 h-[86px] w-full" />}
        </motion.div>
      </AnimatePresence>
      <div className="absolute inset-0" style={{ background: LIGHT }} />
    </div>
  );
}

/* --------------------------------- drawings -------------------------------- */

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** A lotus rangoli: two rings of petals, a ring of dots, and an outer border, drawn in one colour */
function Rangoli({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 400 400" className={className} fill="none" stroke="currentColor" strokeLinecap="round">
      <g strokeOpacity="0.12" strokeWidth="1.5">
        {range(12).map((i) => (
          <path key={`o${i}`} d="M200 142C178 112 182 72 200 38C218 72 222 112 200 142Z" transform={`rotate(${i * 30} 200 200)`} />
        ))}
        {range(12).map((i) => (
          <path key={`m${i}`} d="M200 134L200 66" strokeOpacity="0.7" transform={`rotate(${i * 30} 200 200)`} />
        ))}
        {range(8).map((i) => (
          <path key={`i${i}`} d="M200 170C187 152 189 128 200 108C211 128 213 152 200 170Z" transform={`rotate(${i * 45 + 22.5} 200 200)`} />
        ))}
        <circle cx="200" cy="200" r="26" />
        <circle cx="200" cy="200" r="182" />
        <circle cx="200" cy="200" r="194" strokeDasharray="2 9" />
      </g>
      <g fill="currentColor" fillOpacity="0.13" stroke="none">
        <circle cx="200" cy="200" r="5" />
        {range(24).map((i) => {
          const a = (i * 15 * Math.PI) / 180;
          return <circle key={i} cx={200 + 164 * Math.sin(a)} cy={200 - 164 * Math.cos(a)} r="2.6" />;
        })}
      </g>
    </svg>
  );
}

/** A banana leaf, top to bottom: the blade, its midrib, and the veins running off it */
function BananaLeaf({ className }: { className: string }) {
  const half = (y: number) => 112 * Math.sin((Math.PI * (y - 20)) / 580) ** 0.8;
  const veins = range(23).map((i) => 62 + i * 22);
  return (
    <svg viewBox="0 0 300 620" className={className} fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M150 20C238 120 262 340 168 590L150 604L132 590C38 340 62 120 150 20Z" fill="currentColor" fillOpacity="0.055" strokeOpacity="0.13" strokeWidth="1.6" />
      <path d="M150 34V600" strokeOpacity="0.16" strokeWidth="2.2" />
      <g strokeOpacity="0.1" strokeWidth="1.1">
        {veins.map((y) => {
          const w = half(y + 22) - 6;
          return (
            <g key={y}>
              <path d={`M150 ${y}Q${150 - w * 0.45} ${y + 5} ${150 - w} ${y + 24}`} />
              <path d={`M150 ${y}Q${150 + w * 0.45} ${y + 5} ${150 + w} ${y + 24}`} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** A thoranam: a sagging cord with mango leaves hanging from it, and marigolds between them */
function Thoranam({ className }: { className: string }) {
  const W = 390;
  const SPAN = 130;
  const cordY = (x: number) => 10 + 12 * Math.sin((Math.PI * (((x % SPAN) + SPAN) % SPAN)) / SPAN);
  const cord = range(W / 5 + 1)
    .map((i) => `${i === 0 ? 'M' : 'L'}${i * 5} ${cordY(i * 5).toFixed(1)}`)
    .join('');
  const leaves = range(11).map((i) => 18 + i * 36);
  return (
    <svg viewBox={`0 0 ${W} 90`} preserveAspectRatio="xMidYMin slice" className={className} fill="none" strokeLinecap="round">
      <path d={cord} stroke="#0F2A1D" strokeOpacity="0.16" strokeWidth="1.4" />
      {leaves.map((x, i) => {
        const y = cordY(x);
        // Every other leaf is a little longer, as a strung garland hangs unevenly
        const len = i % 2 ? 40 : 48;
        return (
          <g key={x}>
            <path
              d={`M${x} ${y}C${x - 10} ${y + len * 0.3} ${x - 8} ${y + len * 0.72} ${x} ${y + len}C${x + 8} ${y + len * 0.72} ${x + 10} ${y + len * 0.3} ${x} ${y}Z`}
              fill="#1E7A46"
              fillOpacity="0.1"
              stroke="#1E7A46"
              strokeOpacity="0.2"
              strokeWidth="1.1"
            />
            <path d={`M${x} ${y + 3}V${y + len - 4}`} stroke="#1E7A46" strokeOpacity="0.16" strokeWidth="0.8" />
            {/* a marigold half way to the next leaf */}
            {i < leaves.length - 1 && (
              <g transform={`translate(${x + 18} ${cordY(x + 18) + 7})`}>
                <circle r="6.5" fill="#F4B400" fillOpacity="0.22" stroke="#C98F00" strokeOpacity="0.32" strokeWidth="1" strokeDasharray="2.2 1.6" />
                <circle r="2.2" fill="#C98F00" fillOpacity="0.4" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
