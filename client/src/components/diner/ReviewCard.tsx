import { useState } from 'react';
import type { DinerMenuItem, RestaurantReview } from '@smartdine/shared';
import { Stars } from './DishBits';

const AVATAR_TONES = ['bg-leaf', 'bg-[#2F6FB0]', 'bg-[#8A4FB8]', 'bg-turmeric-deep', 'bg-kumkum', 'bg-[#0E7C86]', 'bg-[#6B5B2E]'];

function toneFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

/** One review laid out the way map listings show them: avatar, name, stars, when, then the words. */
export function ReviewCard({ review, menuById, compact = false }: { review: RestaurantReview; menuById?: Map<string, DinerMenuItem>; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const long = review.text.length > 180;
  const initial = [...review.author.trim()][0]?.toUpperCase() ?? '?';
  return (
    <article className="flex flex-col gap-2" lang={review.language}>
      <header className="flex items-center gap-3">
        {review.author_photo ? (
          <img src={review.author_photo} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold text-paper ${toneFor(review.author)}`}>
            {initial}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold leading-tight">{review.author}</p>
          <p className="text-xs text-ink-3">{review.author_meta}</p>
        </div>
      </header>
      <div className="flex items-center gap-2 text-sm text-ink-3">
        <Stars value={review.rating} />
        <span>{review.relative_time}</span>
      </div>
      <p className={`leading-relaxed text-ink ${!open && long ? 'line-clamp-4' : ''}`}>{review.text}</p>
      {long && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="self-start text-sm font-semibold text-leaf">
          {open ? 'Less' : 'More'}
        </button>
      )}
      {!compact && menuById && review.dishes.length > 0 && (
        <p className="flex flex-wrap gap-1.5">
          {review.dishes.map((id) => (
            <span key={id} className="rounded-full bg-steel px-2.5 py-0.5 text-xs font-semibold text-ink-2">
              {menuById.get(id)?.name ?? id}
            </span>
          ))}
        </p>
      )}
    </article>
  );
}
