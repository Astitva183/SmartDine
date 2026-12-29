import { motion, useReducedMotion, useTransform } from 'motion/react';
import { usePointerSprings, type PointerSprings } from '../intro/introKit';
import { SteelPlate } from '../ui/SteelPlate';

/**
 * Dishes and the things diners say about them, rising slowly like steam in the empty space
 * either side of the table app on a wide screen. They stay in those margins, behind
 * everything and never in the way of a tap: on a phone, where there is no margin, they are
 * not shown at all. Each one sits at its own depth and leans away from the cursor.
 */

type Item =
  | { kind: 'dish'; id: string; name: string; local: string; lang: string; size: number }
  | { kind: 'say'; text: string; lang: string };

const LEFT: Item[] = [
  { kind: 'dish', id: 'masala_dosa', name: 'Masala Dosa', local: 'ಮಸಾಲೆ ದೋಸೆ', lang: 'kn', size: 92 },
  { kind: 'say', text: 'ಈರುಳ್ಳಿ ಬೇಡ', lang: 'kn' },
  { kind: 'dish', id: 'filter_coffee', name: 'Filter Coffee', local: 'फ़िल्टर कॉफ़ी', lang: 'hi', size: 70 },
  { kind: 'say', text: 'चीनी कम', lang: 'hi' },
  { kind: 'dish', id: 'kesari_bath', name: 'Kesari Bath', local: 'ಕೇಸರಿ ಬಾತ್', lang: 'kn', size: 80 },
  { kind: 'say', text: 'extra chutney', lang: 'en' },
  { kind: 'dish', id: 'ven_pongal', name: 'Ven Pongal', local: 'வெண் பொங்கல்', lang: 'ta', size: 74 },
];

const RIGHT: Item[] = [
  { kind: 'dish', id: 'idli_vada', name: 'Idli Vada', local: 'ಇಡ್ಲಿ ವಡೆ', lang: 'kn', size: 84 },
  { kind: 'say', text: 'காரம் குறைவு', lang: 'ta' },
  { kind: 'dish', id: 'bisi_bele_bath', name: 'Bisi Bele Bath', local: 'ಬಿಸಿಬೇಳೆ ಬಾತ್', lang: 'kn', size: 76 },
  { kind: 'say', text: 'ఇంకో కాఫీ', lang: 'te' },
  { kind: 'dish', id: 'mysore_pak', name: 'Mysore Pak', local: 'ಮೈಸೂರು ಪಾಕ್', lang: 'kn', size: 66 },
  { kind: 'say', text: 'ഒരു ചായ', lang: 'ml' },
  { kind: 'dish', id: 'masala_chai', name: 'Masala Chai', local: 'मसाला चाय', lang: 'hi', size: 72 },
];

function Floater({ item, i, n, side, pointer }: { item: Item; i: number; n: number; side: 'left' | 'right'; pointer: PointerSprings }) {
  // Spread evenly through one cycle so the margins are never empty or crowded
  const duration = 34 + (i % 3) * 5;
  const delay = -((i / n) * duration);
  const depth = 12 + ((i * 7) % 4) * 9;
  const x = useTransform(pointer.nx, (v) => v * -depth);
  const y = useTransform(pointer.ny, (v) => v * -depth * 0.6);
  // Zig-zag across the margin, measured from the screen edge so nothing reaches the app column
  const fromEdge = [6, 36, 14, 40, 8, 30, 18][i % 7];

  return (
    <div className="absolute top-0" style={{ [side]: `${fromEdge}%`, animation: `sd-rise ${duration}s linear ${delay}s infinite` }}>
      <motion.div style={{ x, y }}>
        <div style={{ animation: `sd-sway ${7 + (i % 4)}s ease-in-out ${-i}s infinite` }}>
          {item.kind === 'dish' ? (
            <div className="flex flex-col items-center gap-1.5 text-center">
              <SteelPlate menuItemId={item.id} name={item.name} size={item.size} />
              <span className="font-wide text-sm font-bold text-ink/70">{item.name}</span>
              <span lang={item.lang} className="-mt-1 text-sm font-semibold text-leaf-deep/70">
                {item.local}
              </span>
            </div>
          ) : (
            <span lang={item.lang} className="font-wide text-[1.6rem] leading-none font-bold whitespace-nowrap text-ink/25">
              {item.text}
            </span>
          )}
        </div>
      </motion.div>
    </div>
  );
}

export function DishCloud() {
  const reduce = useReducedMotion();
  const pointer = usePointerSprings();
  if (reduce) return null;
  const fade = 'linear-gradient(to bottom, transparent 0, #000 22%, #000 72%, transparent 96%)';
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-16 bottom-0 -z-[5] hidden overflow-hidden select-none xl:block" style={{ maskImage: fade, WebkitMaskImage: fade }}>
      {/* The app column is 36rem wide; each margin stops 1.5rem short of it. Shown from 1280px, where the margins are wide enough */}
      <div className="absolute inset-y-0 left-0 w-[calc(50%-19.5rem)]">
        {LEFT.map((item, i) => (
          <Floater key={i} item={item} i={i} n={LEFT.length} side="left" pointer={pointer} />
        ))}
      </div>
      <div className="absolute inset-y-0 right-0 w-[calc(50%-19.5rem)]">
        {RIGHT.map((item, i) => (
          <Floater key={i} item={item} i={i} n={RIGHT.length} side="right" pointer={pointer} />
        ))}
      </div>
    </div>
  );
}
