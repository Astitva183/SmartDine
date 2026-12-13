import { useEffect, useState } from 'react';
import { dishPhotoSrcSet, dishPhotoUrl } from '../../data/dishPhotos';

/**
 * A dish served on a round steel plate, the way a darshini brings it to the table.
 * Every photo gets the same rim, so photos shot on different tables read as one menu.
 * Decorative: the dish name always sits next to it.
 */
export function SteelPlate({
  menuItemId,
  name,
  size = 72,
  muted = false,
  className = '',
}: {
  menuItemId: string;
  name: string;
  /** Outer diameter in px */
  size?: number;
  muted?: boolean;
  className?: string;
}) {
  const src = dishPhotoUrl(menuItemId);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const rim = Math.max(3, Math.round(size * 0.075));

  return (
    <span
      aria-hidden="true"
      className={`steel-rim relative block shrink-0 rounded-full ${muted ? 'opacity-50 grayscale' : ''} ${className}`}
      style={{ width: size, height: size, padding: rim }}
    >
      <span className="relative block h-full w-full overflow-hidden rounded-full bg-steel-2 shadow-[inset_0_2px_6px_rgba(15,42,29,0.45)]">
        {src && !failed ? (
          <img
            src={src}
            srcSet={dishPhotoSrcSet(menuItemId)}
            sizes={`${size}px`}
            alt=""
            width={size}
            height={size}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="font-wide flex h-full w-full items-center justify-center font-bold text-ink-3" style={{ fontSize: size * 0.32 }}>
            {name.charAt(0)}
          </span>
        )}
        {/* the plate's food well catches a little light on its upper edge */}
        <span className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_-1px_0_rgba(255,255,255,0.35)]" />
      </span>
    </span>
  );
}
