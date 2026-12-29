import { ExternalLink } from 'lucide-react';
import type { DinerMenuItem, ReviewsPayload } from '@smartdine/shared';
import { useT } from '../../diner/i18n';
import { Sheet } from '../ui/Sheet';
import { Stars } from './DishBits';
import { ReviewCard } from './ReviewCard';

export function ReviewsSheet({ reviews, menuById, onClose }: { reviews: ReviewsPayload; menuById: Map<string, DinerMenuItem>; onClose: () => void }) {
  const { t } = useT();
  const counts = [5, 4, 3, 2, 1].map((star) => ({ star, n: reviews.reviews.filter((r) => Math.round(r.rating) === star).length }));
  const max = Math.max(1, ...counts.map((c) => c.n));

  return (
    <Sheet titleId="reviews-title" title={t.reviews} subtitle={reviews.place.name} onClose={onClose} closeLabel={t.close} zIndex="z-50">
      <div className="flex items-center gap-5 rounded-[22px] bg-steel/60 p-4">
        <div className="flex flex-col items-center">
          <span className="text-5xl leading-none font-bold tnum">{reviews.place.rating.toFixed(1)}</span>
          <Stars value={reviews.place.rating} className="mt-1.5" />
          <span className="mt-1 text-sm text-ink-2 tnum">{reviews.place.total.toLocaleString('en-IN')}</span>
        </div>
        <ul className="flex flex-1 flex-col gap-1" aria-label="Ratings in these reviews">
          {counts.map(({ star, n }) => (
            <li key={star} className="flex items-center gap-2 text-xs text-ink-2">
              <span className="w-2 tnum">{star}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-steel-3/70">
                <span className="block h-full rounded-full bg-turmeric-deep" style={{ width: `${(n / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </div>

      {reviews.smartdine.count > 0 && reviews.smartdine.average !== null && (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
          <Stars value={reviews.smartdine.average} />
          <span>
            <b className="text-ink tnum">{reviews.smartdine.average.toFixed(1)}</b> {t.smartdineRatings} ({reviews.smartdine.count} {t.ratings})
          </span>
        </p>
      )}

      <p className={`mt-4 rounded-2xl px-3.5 py-2.5 text-sm ${reviews.source === 'sample' ? 'bg-turmeric-tint text-ink' : 'bg-leaf-tint text-leaf-deep'}`}>
        {reviews.source === 'sample' ? t.sampleReviews : t.fromGoogle}
      </p>

      <div className="mt-5 flex flex-col divide-y divide-steel-2">
        {reviews.reviews.map((r) => (
          <div key={r.id} className="py-5 first:pt-0">
            <ReviewCard review={r} menuById={menuById} />
          </div>
        ))}
      </div>

      {reviews.source === 'google' && reviews.place.maps_url && (
        <a href={reviews.place.maps_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 font-semibold text-leaf">
          {t.fromGoogle} <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      )}
    </Sheet>
  );
}
