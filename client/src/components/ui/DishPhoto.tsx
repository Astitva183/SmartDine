import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import { dishPhotoSrcSet, dishPhotoUrl } from '../../data/dishPhotos';

const SIZE = {
  xs: { px: 44, box: 'h-11 w-11 rounded-xl', letter: 'text-base' },
  sm: { px: 56, box: 'h-14 w-14 rounded-2xl', letter: 'text-lg' },
  md: { px: 72, box: 'h-[72px] w-[72px] rounded-[20px]', letter: 'text-2xl' },
  lg: { px: 88, box: 'h-[88px] w-[88px] rounded-[24px]', letter: 'text-3xl' },
} as const;

interface DishPhotoProps {
  menuItemId: string;
  /** Used for the lettered fallback when there is no photo */
  name: string;
  size?: keyof typeof SIZE;
  /** Pop in with a turmeric ring, for a dish that was just noted on the order */
  pop?: boolean;
  /** Faded and grey, for removed, unavailable or can't-make dishes */
  muted?: boolean;
  className?: string;
}

/**
 * Square dish photo. Decorative: the dish name always sits next to it, so it is
 * hidden from screen readers. Falls back to the dish's first letter on a steel tile.
 */
export function DishPhoto({ menuItemId, name, size = 'md', pop = false, muted = false, className = '' }: DishPhotoProps) {
  const src = dishPhotoUrl(menuItemId);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const s = SIZE[size];

  return (
    <span aria-hidden="true" className={`relative block shrink-0 ${s.box} ${className}`}>
      {pop && (
        <motion.span
          initial={{ scale: 0.7, opacity: 0.95 }}
          animate={{ scale: 1.55, opacity: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1], delay: 0.08 }}
          className={`pointer-events-none absolute inset-0 ring-2 ring-turmeric ${s.box}`}
        />
      )}
      <motion.span
        initial={pop ? { scale: 0.3, rotate: -16, opacity: 0 } : false}
        animate={{ scale: 1, rotate: 0, opacity: muted ? 0.45 : 1 }}
        transition={SD_MOTION.spring}
        className={`group/photo relative block h-full w-full overflow-hidden bg-steel-2 shadow-[0_10px_22px_-8px_rgba(15,42,29,0.55),0_2px_4px_-1px_rgba(15,42,29,0.25)] ring-[3px] ring-paper ${s.box} ${
          muted ? 'grayscale' : ''
        }`}
      >
        {src && !failed ? (
          <img
            src={src}
            srcSet={dishPhotoSrcSet(menuItemId)}
            sizes={`${s.px}px`}
            alt=""
            width={s.px}
            height={s.px}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
            className="h-full w-full scale-[1.04] object-cover saturate-[1.15] contrast-[1.05] transition-transform duration-500 ease-out group-hover/photo:scale-[1.14]"
          />
        ) : (
          <span className={`font-wide flex h-full w-full items-center justify-center font-bold text-ink-3 ${s.letter}`}>
            {name.charAt(0)}
          </span>
        )}
        {/* Glossy top edge, in step with the glass controls */}
        <span className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]" />
      </motion.span>
    </span>
  );
}
